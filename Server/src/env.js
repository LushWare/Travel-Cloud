import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import {
  DEFAULT_INTERNAL_PORT_BASE,
  DEFAULT_PUBLIC_PORT,
  HIDDEN_ENV,
  PRISMA_ENV,
  envPrefix,
} from '../monolith.config.js';

const toPort = (value, fallback, name) => {
  if (value === undefined || value === '') return fallback;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${name} must be a port number, got "${value}"`);
  }
  return port;
};

/**
 * Decide where every module listens and which URLs reach it.
 * Pure: reads only the `env` object it is given.
 */
export function buildTopology(modules, env) {
  const publicPort = toPort(env.PORT, DEFAULT_PUBLIC_PORT, 'PORT');
  const internalBase = toPort(env.MONOLITH_INTERNAL_PORT_BASE, DEFAULT_INTERNAL_PORT_BASE, 'MONOLITH_INTERNAL_PORT_BASE');
  const publicHost = env.MONOLITH_HOST || '0.0.0.0';

  const services = modules.map((m) => ({
    ...m,
    prefix: envPrefix(m.dir),
    listenPort: m.public ? publicPort : internalBase + (m.port - 3000),
    host: m.public ? publicHost : '127.0.0.1',
  }));

  const seen = new Map();
  for (const s of services) {
    if (seen.has(s.listenPort)) {
      throw new Error(`Port ${s.listenPort} is assigned to both ${seen.get(s.listenPort)} and ${s.dir}`);
    }
    seen.set(s.listenPort, s.dir);
  }

  const serviceUrls = Object.fromEntries(
    services.filter((s) => s.urlEnv).map((s) => [s.urlEnv, `http://127.0.0.1:${s.listenPort}`]),
  );

  return { publicPort, publicHost, services, serviceUrls };
}

/** Parse Server/env/<dir>.env the same way `import 'dotenv/config'` would. */
export function readServiceEnvFile(envDir, dir) {
  const file = path.join(envDir, `${dir}.env`);
  if (!fs.existsSync(file)) return { file, vars: {}, found: false };
  return { file, vars: dotenv.parse(fs.readFileSync(file)), found: true };
}

/**
 * A stand-in for `process.env` as one service would see it as a microservice:
 * the real environment wins over its .env file (dotenv never overrides), with
 * a `<PREFIX>__NAME` variable in the real environment overriding NAME for this
 * service only. `forced` values (PORT, service URLs) always win. Writes and
 * deletes stay local to this service, as they would in its own process.
 */
export function createServiceEnv({ prefix, fileVars, osEnv, forced = {}, hidden = HIDDEN_ENV, allPrefixes = [] }) {
  const own = `${prefix}__`;
  const foreign = allPrefixes.filter((p) => p !== prefix).map((p) => `${p}__`);
  const hiddenSet = new Set(hidden);
  const local = new Map(); // name -> string | undefined (deleted)
  const isForeign = (key) => foreign.some((p) => key.startsWith(p));

  const lookup = (name) => {
    if (typeof name !== 'string') return undefined;
    if (Object.hasOwn(forced, name)) return forced[name];
    if (local.has(name)) return local.get(name);
    if (hiddenSet.has(name)) return undefined;
    if (osEnv[own + name] !== undefined) return osEnv[own + name];
    if (osEnv[name] !== undefined && !isForeign(name) && !name.startsWith(own)) return osEnv[name];
    return Object.hasOwn(fileVars, name) ? fileVars[name] : undefined;
  };

  const keys = () => {
    const names = new Set([...Object.keys(fileVars), ...Object.keys(forced)]);
    for (const key of Object.keys(osEnv)) {
      if (key.startsWith(own)) names.add(key.slice(own.length));
      else if (!isForeign(key)) names.add(key);
    }
    for (const [name, value] of local) {
      if (value === undefined) names.delete(name);
      else names.add(name);
    }
    return [...names].filter((n) => lookup(n) !== undefined);
  };

  return new Proxy({}, {
    get: (_t, name) => lookup(name),
    has: (_t, name) => lookup(name) !== undefined,
    set: (_t, name, value) => { local.set(name, String(value)); return true; },
    deleteProperty: (_t, name) => { local.set(name, undefined); return true; },
    ownKeys: () => keys(),
    getOwnPropertyDescriptor: (_t, name) => {
      const value = lookup(name);
      return value === undefined ? undefined : { value, writable: true, enumerable: true, configurable: true };
    },
  });
}

/**
 * Build every service's environment view and fill in the process-global
 * variables that code outside the scoped views reads directly:
 *   - the service URLs (read by shared packages such as policy-retrieval),
 *   - <PREFIX>__DATABASE_URL / DIRECT_URL (read by each service's Prisma engine),
 *   - any variable every service that defines it agrees on (read by libraries
 *     that look at process.env themselves). Disagreeing ones stay out, and are
 *     reported by name only.
 */
export function installEnvironment({ topology, envDir, osEnv = process.env, target = globalThis, readFile = readServiceEnvFile }) {
  const snapshot = { ...osEnv };
  const allPrefixes = topology.services.map((s) => s.prefix);
  const views = {};
  const missingFiles = [];
  const values = new Map(); // name -> Set of values across services

  for (const s of topology.services) {
    const { vars, found, file } = readFile(envDir, s.dir);
    if (!found) missingFiles.push(file);
    const forced = { ...topology.serviceUrls, PORT: String(s.listenPort) };
    views[s.dir] = createServiceEnv({ prefix: s.prefix, fileVars: vars, osEnv: snapshot, forced, allPrefixes });

    for (const name of Object.keys(vars)) {
      if (!values.has(name)) values.set(name, new Set());
      values.get(name).add(views[s.dir][name]);
    }
    for (const name of PRISMA_ENV) {
      const value = views[s.dir][name];
      if (value !== undefined) osEnv[`${s.prefix}__${name}`] = value;
    }
  }

  for (const [name, url] of Object.entries(topology.serviceUrls)) osEnv[name] = url;

  const conflicting = [];
  const managed = new Set(['PORT', ...Object.keys(topology.serviceUrls), ...HIDDEN_ENV]);
  for (const [name, set] of values) {
    if (managed.has(name)) continue;
    if (set.size > 1) conflicting.push(name);
    else if (osEnv[name] === undefined) {
      const [value] = set;
      if (value !== undefined) osEnv[name] = value;
    }
  }

  target.__monolithEnv = views;
  return { views, missingFiles, conflicting: conflicting.sort() };
}
