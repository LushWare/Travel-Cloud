// Source transforms applied to the code copied from Services/. Each one keeps
// line numbers unchanged, so stack traces still point at the same lines as
// the original service.

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const IMPORT_LEAD = String.raw`(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)`;

/** `process.env` -> this service's scoped view, installed by src/env.js. */
export function scopeProcessEnv(source, dir) {
  let count = 0;
  const out = source.replace(/\bprocess\.env\b/g, () => {
    count += 1;
    return `globalThis.__monolithEnv[${JSON.stringify(dir)}]`;
  });
  return { source: out, count };
}

/**
 * Rewrite a package specifier in import/require positions, keeping any
 * subpath: `from 'zod'` and `from 'zod/v4'` -> `from 'zod-v3'`, `'zod-v3/v4'`.
 */
export function renamePackage(source, from, to, { allowSubpath = true } = {}) {
  const re = new RegExp(`${IMPORT_LEAD}(['"])${escapeRe(from)}(/[^'"]*)?\\2`, 'g');
  let count = 0;
  const out = source.replace(re, (match, lead, quote, sub = '') => {
    if (sub && !allowSubpath) {
      throw new Error(`Cannot rewrite subpath import '${from}${sub}'`);
    }
    count += 1;
    return `${lead}${quote}${to}${sub}${quote}`;
  });
  return { source: out, count };
}

/** `import 'dotenv/config';` -> a comment on the same line. src/env.js loads env instead. */
export function dropDotenvConfig(source) {
  let count = 0;
  const out = source.replace(/^[ \t]*import\s+(['"])dotenv\/config\1;?[ \t]*(\r?)$/gm, (_m, _q, cr) => {
    count += 1;
    return `// [monolith] env is loaded once per service by Server/src/env.js${cr}`;
  });
  return { source: out, count };
}

/**
 * Point a copied schema's generated client at modules/<dir>/generated/prisma
 * and give its database variables a per-service name.
 */
export function patchPrismaSchema(schema, prefix, envNames) {
  const generator = /(generator\s+client\s*\{[^}]*?provider\s*=\s*"prisma-client-js"[^\n]*\n)/;
  if (!generator.test(schema)) throw new Error('schema has no prisma-client-js generator block');
  if (/generator\s+client\s*\{[^}]*\boutput\s*=/.test(schema)) {
    throw new Error('schema already sets a generator output; the monolith needs to choose it');
  }
  const eol = schema.includes('\r\n') ? '\r\n' : '\n';
  let out = schema.replace(generator, `$1  output          = "../generated/prisma"${eol}`);
  for (const name of envNames) {
    const re = new RegExp(`env\\("${escapeRe(name)}"\\)`, 'g');
    out = out.replace(re, `env("${prefix}__${name}")`);
  }
  return out;
}

/**
 * Every module specifier a file imports: static, side-effect, re-export and
 * dynamic imports with a string literal.
 */
export function importSpecifiers(source) {
  const specs = new Set();
  const patterns = [
    /\bimport\s+(?:[\w*{}\s,$]+\s+from\s+)?(['"])([^'"]+)\1/g,
    /\bexport\s+(?:\*(?:\s+as\s+\w+)?|\{[^}]*\})\s*from\s*(['"])([^'"]+)\1/g,
    /\bimport\s*\(\s*(['"])([^'"]+)\1\s*\)/g,
  ];
  for (const re of patterns) {
    for (const m of source.matchAll(re)) specs.add(m[2]);
  }
  return [...specs];
}

/**
 * Which of `names` a file refers to as a quoted package name, e.g. pino's
 * `transport: { target: 'pino-pretty' }`. Libraries load such packages by name
 * at runtime, so they never show up as imports. Matches `'name'`, `"name"`
 * and `'name/sub'`, not names inside a longer string, and ignores comments.
 */
export function referencedPackageNames(source, names) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  return names.filter((name) => new RegExp(`(['"])${escapeRe(name)}(/[^'"]*)?\\1`).test(code));
}

/** '@scope/name/sub' -> '@scope/name', 'name/sub' -> 'name'. */
export function packageName(specifier) {
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}
