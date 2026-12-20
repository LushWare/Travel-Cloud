#!/usr/bin/env node
// Regenerate Server/modules/ from Services/. Services/ is the source of truth.
// Never edit modules/ by hand: change the service, then re-run this script.
//
//   node scripts/sync-from-services.mjs           write the copy
//   node scripts/sync-from-services.mjs --check   exit 1 if the copy is out of date
//
// What it produces:
//   modules/<service>/src/**            the service's runtime code, with tests left out
//   modules/<service>/prisma/schema.prisma
//   modules/shared/<package>/**         Services/shared packages, with tests left out
//   env/<service>.env.example           each service's env template
//   .env.example                        one template for every variable any service reads
//   package.json "dependencies"         the merged dependencies of all of them
//
// The copied code gets a few mechanical rewrites, each one line-for-line:
//   process.env                  -> globalThis.__monolithEnv["<service>"]  (per-service env)
//   import 'dotenv/config'       -> a comment                         (src/env.js loads env)
//   '@prisma/client'             -> '#prisma/<service>'               (one client per schema)
//   '<pkg>' of another major     -> '<pkg>-v<major>'                  (e.g. zod 3 vs zod 4)
// It then checks that every import in the copy resolves. If anything fails,
// nothing is written.
import fs from 'node:fs';
import path from 'node:path';
import { builtinModules } from 'node:module';
import { fileURLToPath } from 'node:url';
import { HIDDEN_ENV, MODULES, OWN_DEPENDENCIES, PRISMA_ENV, envPrefix } from '../monolith.config.js';
import { buildEnvExample, envReads, parseEnvExample } from './lib/envExample.js';
import { mergeDependencies } from './lib/deps.js';
import {
  dropDotenvConfig, importSpecifiers, packageName, patchPrismaSchema, referencedPackageNames, renamePackage, scopeProcessEnv,
} from './lib/transform.js';

const SERVER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVICES = path.resolve(SERVER, '..', 'Services');
const MANIFEST = 'modules/.sync-manifest.json';
const CHECK = process.argv.includes('--check');

const posix = (p) => p.split(path.sep).join('/');
const isJs = (f) => /\.(m?js|cjs)$/.test(f);
const isTest = (rel) => /(^|\/)(__tests__|__mocks__)(\/|$)/.test(rel) || /\.(test|spec)\.[cm]?js$/.test(rel);
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

function walk(dir, base = dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : walk(full, base);
    return [posix(path.relative(base, full))];
  });
}

// ── Gather ─────────────────────────────────────────────────────────────────────
const sharedPackages = fs.readdirSync(path.join(SERVICES, 'shared'), { withFileTypes: true })
  .filter((d) => d.isDirectory() && fs.existsSync(path.join(SERVICES, 'shared', d.name, 'package.json')))
  .map((d) => {
    const pkg = readJson(path.join(SERVICES, 'shared', d.name, 'package.json'));
    return { dir: d.name, id: `shared/${d.name}`, pkg };
  });
const sharedNames = new Map(sharedPackages.map((s) => [s.pkg.name, s.dir]));

const isLocalRange = (range) => /^(file|link):/.test(range);
const externalDeps = (deps = {}) => Object.fromEntries(Object.entries(deps).filter(([, r]) => !isLocalRange(r)));

const modules = MODULES.map((m) => {
  const root = path.join(SERVICES, m.dir);
  if (!fs.existsSync(path.join(root, 'src', 'index.js'))) throw new Error(`${m.dir}: src/index.js not found`);
  const pkg = readJson(path.join(root, 'package.json'));
  for (const [name, range] of Object.entries(pkg.dependencies || {})) {
    if (isLocalRange(range) && !sharedNames.has(name)) throw new Error(`${m.dir}: local dependency ${name} is not a Services/shared package`);
  }
  return { ...m, id: m.dir, root, pkg, hasSchema: fs.existsSync(path.join(root, 'prisma', 'schema.prisma')) };
});

// A devDependency the runtime code names in a string is needed at runtime too:
// every service's logger loads 'pino-pretty' by name when NODE_ENV is not
// production. As a microservice it is there because `npm install` includes
// devDependencies; here it has to be a real dependency.
const promoted = {}; // name -> [module dirs]
for (const m of modules) {
  const devNames = Object.keys(m.pkg.devDependencies || {});
  const found = new Set();
  for (const rel of walk(path.join(m.root, 'src'))) {
    if (isTest(rel) || !isJs(rel)) continue;
    for (const name of referencedPackageNames(fs.readFileSync(path.join(m.root, 'src', rel), 'utf8'), devNames)) found.add(name);
  }
  m.runtimeDevDeps = Object.fromEntries([...found].map((name) => [name, m.pkg.devDependencies[name]]));
  for (const name of found) (promoted[name] ??= []).push(m.dir);
}

const { dependencies: merged, rewrites, warnings } = mergeDependencies([
  ...modules.map((m) => ({ id: m.id, dependencies: { ...externalDeps(m.runtimeDevDeps), ...externalDeps(m.pkg.dependencies) } })),
  ...sharedPackages.map((s) => ({ id: s.id, dependencies: externalDeps(s.pkg.dependencies) })),
]);
for (const name of OWN_DEPENDENCIES) {
  if (!merged[name]) throw new Error(`No service depends on ${name}, which the monolith itself needs; add it to Server/package.json by hand`);
}
const dependencies = { ...merged };
for (const s of sharedPackages) dependencies[s.pkg.name] = `file:modules/shared/${s.dir}`;

// ── Transform ──────────────────────────────────────────────────────────────────
const outputs = new Map(); // path relative to Server/ -> Buffer
const envSources = []; // for .env.example
const stats = { files: 0, envRewrites: 0, prismaRewrites: 0, aliasRewrites: 0, dotenvDropped: 0 };

const applyAliases = (source, id) => {
  let out = source;
  for (const [name, alias] of Object.entries(rewrites[id] || {})) {
    const r = renamePackage(out, name, alias);
    out = r.source;
    stats.aliasRewrites += r.count;
  }
  return out;
};

for (const m of modules) {
  const reads = new Map();
  for (const rel of walk(path.join(m.root, 'src'))) {
    if (isTest(rel)) continue;
    const buf = fs.readFileSync(path.join(m.root, 'src', rel));
    const target = `modules/${m.dir}/src/${rel}`;
    stats.files += 1;
    if (!isJs(rel)) { outputs.set(target, buf); continue; }

    let source = buf.toString('utf8');
    for (const [name, hasDefault] of envReads(source)) reads.set(name, (reads.get(name) ?? true) && hasDefault);
    let r = dropDotenvConfig(source); source = r.source; stats.dotenvDropped += r.count;
    r = scopeProcessEnv(source, m.dir); source = r.source; stats.envRewrites += r.count;
    r = renamePackage(source, '@prisma/client', `#prisma/${m.dir}`, { allowSubpath: false });
    source = r.source; stats.prismaRewrites += r.count;
    if (r.count && !m.hasSchema) throw new Error(`${target} imports @prisma/client but ${m.dir} has no prisma/schema.prisma`);
    source = applyAliases(source, m.id);
    outputs.set(target, Buffer.from(source, 'utf8'));
  }

  if (m.hasSchema) {
    const schema = fs.readFileSync(path.join(m.root, 'prisma', 'schema.prisma'), 'utf8');
    outputs.set(`modules/${m.dir}/prisma/schema.prisma`, Buffer.from(patchPrismaSchema(schema, envPrefix(m.dir), PRISMA_ENV), 'utf8'));
  }

  const example = path.join(m.root, '.env.example');
  const exampleText = fs.existsSync(example) ? fs.readFileSync(example, 'utf8') : '';
  if (exampleText) outputs.set(`env/${m.dir}.env.example`, Buffer.from(exampleText, 'utf8'));
  envSources.push({ dir: m.dir, prefix: envPrefix(m.dir), example: parseEnvExample(exampleText), reads });
}

const MONOLITH_ENV = ['PORT', 'NODE_ENV', 'MONOLITH_HOST', 'MONOLITH_INTERNAL_PORT_BASE', 'MONOLITH_LOG_LEVEL', 'MONOLITH_CORS_EXTRA_ORIGINS'];
outputs.set('.env.example', Buffer.from(buildEnvExample({
  services: envSources,
  managed: new Set([...MONOLITH_ENV, ...HIDDEN_ENV, ...MODULES.filter((m) => m.urlEnv).map((m) => m.urlEnv)]),
  header: [
    '# Travel CRM monolith: environment for every service, in one file.',
    '# GENERATED by scripts/sync-from-services.mjs from Services/*/.env.example and the',
    '# variables the services\' code reads. Do not edit: copy it to Server/.env and fill that in.',
    '#',
    '# Every variable here applies to every service. To give one service its own',
    '# value, add PREFIX__NAME, e.g. RECOMMENDATION__OPENAI_MODEL=... (prefix = the',
    '# service folder name without "-service", upper-cased). PREFIX__NAME wins over NAME.',
    '#',
    '# Left out on purpose, because the monolith sets them itself: PORT for each',
    '# service, every *_SERVICE_URL (rewired to loopback), K_SERVICE and CLOUD_RUN_JOB.',
    '#',
    '# Alternative: per-service files in env/<service>.env (npm run env:copy). They',
    '# behave like each service\'s own .env; this file then acts as the real environment',
    '# and wins over them.',
    '',
    '# ─── Monolith ───────────────────────────────────────────────────────────────',
    '# Public port of the gateway (the frontends call http://localhost:3000/api/v1).',
    'PORT=3000',
    'NODE_ENV=development',
    '# Interface the gateway listens on. Services always bind 127.0.0.1.',
    'MONOLITH_HOST=0.0.0.0',
    '# Services listen on this base + (their microservice port - 3000): 4101-4113.',
    'MONOLITH_INTERNAL_PORT_BASE=4100',
    'MONOLITH_LOG_LEVEL=info',
    '# Browsers may call the API only from CLIENT_URL, MANAGEMENT_URL (below) and',
    '# these extra origins, comma-separated full URLs, e.g. https://www.example.com.',
    '# The monolith will not start without CLIENT_URL or MANAGEMENT_URL; there is no built-in default.',
    'MONOLITH_CORS_EXTRA_ORIGINS=',
  ],
}), 'utf8'));

for (const s of sharedPackages) {
  const root = path.join(SERVICES, 'shared', s.dir);
  const { devDependencies, scripts, ...pkg } = s.pkg; // tooling only; never installed here
  outputs.set(`modules/shared/${s.dir}/package.json`, Buffer.from(`${JSON.stringify(pkg, null, 2)}\n`, 'utf8'));
  for (const rel of walk(path.join(root, 'src'))) {
    if (isTest(rel)) continue;
    const buf = fs.readFileSync(path.join(root, 'src', rel));
    const target = `modules/shared/${s.dir}/src/${rel}`;
    stats.files += 1;
    outputs.set(target, isJs(rel) ? Buffer.from(applyAliases(buf.toString('utf8'), s.id), 'utf8') : buf);
  }
}

// ── Validate: every import in the copy must resolve ────────────────────────────
const builtins = new Set(builtinModules.flatMap((b) => [b, `node:${b}`]));
const errors = [];
for (const [file, buf] of outputs) {
  if (!isJs(file)) continue;
  for (const spec of importSpecifiers(buf.toString('utf8'))) {
    if (spec.startsWith('.')) {
      const resolved = posix(path.posix.normalize(path.posix.join(path.posix.dirname(file), spec)));
      if (!outputs.has(resolved)) errors.push(`${file}: '${spec}' does not resolve inside the copy`);
    } else if (spec.startsWith('#prisma/')) {
      const dir = spec.slice('#prisma/'.length);
      if (!outputs.has(`modules/${dir}/prisma/schema.prisma`)) errors.push(`${file}: '${spec}' has no schema`);
    } else if (!builtins.has(spec) && !builtins.has(spec.split('/')[0]) && !dependencies[packageName(spec)]) {
      errors.push(`${file}: package '${packageName(spec)}' is not a dependency`);
    }
  }
}
if (errors.length) {
  console.error(`sync aborted, nothing written. ${errors.length} unresolved import(s):\n  ${errors.join('\n  ')}`);
  process.exit(1);
}

// ── Compare / write ────────────────────────────────────────────────────────────
const sortKeys = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
const pkgFile = path.join(SERVER, 'package.json');
const serverPkg = readJson(pkgFile);
const nextPkg = { ...serverPkg, dependencies: sortKeys(dependencies) };
const pkgText = `${JSON.stringify(nextPkg, null, 2)}\n`;

const files = [...outputs.keys()].sort();
const manifestText = `${JSON.stringify({ note: 'Generated by scripts/sync-from-services.mjs. Do not edit modules/ by hand.', files }, null, 2)}\n`;
outputs.set(MANIFEST, Buffer.from(manifestText, 'utf8'));

const previous = fs.existsSync(path.join(SERVER, MANIFEST)) ? readJson(path.join(SERVER, MANIFEST)).files : [];
const stale = previous.filter((f) => !outputs.has(f));
const changed = [...outputs].filter(([rel, buf]) => {
  const full = path.join(SERVER, rel);
  return !fs.existsSync(full) || !fs.readFileSync(full).equals(buf);
}).map(([rel]) => rel);
const pkgChanged = fs.readFileSync(pkgFile, 'utf8').replace(/\r\n/g, '\n') !== pkgText;

if (CHECK) {
  const drift = [...changed, ...stale.map((f) => `${f} (stale)`), ...(pkgChanged ? ['package.json'] : [])];
  if (drift.length) {
    console.error(`Server/modules is out of date with Services/ (${drift.length} file(s)). Run: npm run sync\n  ${drift.slice(0, 30).join('\n  ')}`);
    process.exit(1);
  }
  console.log('Server/modules is in sync with Services/.');
  process.exit(0);
}

for (const rel of changed) {
  const full = path.join(SERVER, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, outputs.get(rel));
}
for (const rel of stale) {
  const full = path.join(SERVER, rel);
  if (fs.existsSync(full)) fs.unlinkSync(full);
  // Remove directories the stale file leaves empty, never anything else.
  for (let dir = path.dirname(full); dir.startsWith(path.join(SERVER, 'modules')) && fs.readdirSync(dir).length === 0; dir = path.dirname(dir)) {
    fs.rmdirSync(dir);
  }
}
if (pkgChanged) fs.writeFileSync(pkgFile, pkgText);

const aliasSummary = Object.entries(rewrites).map(([id, map]) => `${id}: ${Object.entries(map).map(([n, a]) => `${n}->${a}`).join(', ')}`);
console.log([
  `Synced ${modules.length} modules and ${sharedPackages.length} shared packages (${stats.files} files).`,
  `  ${changed.length} file(s) written, ${stale.length} stale file(s) removed${pkgChanged ? ', package.json dependencies updated' : ''}.`,
  `  rewrites: ${stats.envRewrites} process.env, ${stats.prismaRewrites} @prisma/client, ${stats.dotenvDropped} dotenv/config, ${stats.aliasRewrites} version-alias imports`,
  ...aliasSummary.map((s) => `  alias  ${s}`),
  ...Object.entries(promoted).map(([name, dirs]) => `  runtime devDependency ${name} (${dirs.length} module(s)) installed as a dependency`),
  ...warnings.map((w) => `  warn   ${w}`),
  pkgChanged ? '  Dependencies changed: run npm install, then npm run db:generate.' : '',
].filter(Boolean).join('\n'));
