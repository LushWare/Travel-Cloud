// Monolith entry point: runs every service from Services/ (copied into
// modules/ by scripts/sync-from-services.mjs) inside this one process.
//
// Each service keeps its own Express app, its own Prisma client and its own
// view of the environment. The gateway is the only public listener; it proxies
// to the services' loopback ports exactly as it proxies to their containers,
// so routing, auth headers, CORS stripping and error shapes are unchanged.
//
// One deliberate difference: public CORS. The gateway's own policy accepts any
// origin; here a guard in front of it accepts only CLIENT_URL, MANAGEMENT_URL
// and MONOLITH_CORS_EXTRA_ORIGINS (see src/cors.js).
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import pino from 'pino';
import { MODULES } from '../monolith.config.js';
import { resolveAllowedOrigins, withCorsGuard } from './cors.js';
import { buildTopology, installEnvironment } from './env.js';
import { patchExpressListen } from './listen.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Server/.env (template: .env.example) acts like the real environment: anything
// set there applies to every service, and PREFIX__NAME applies to one.
const rootEnv = dotenv.config({ path: path.join(ROOT, '.env') });
const usingRootEnv = !rootEnv.error;

const logger = pino({ name: 'monolith', level: process.env.MONOLITH_LOG_LEVEL || 'info' });

const topology = buildTopology(MODULES, process.env);
const { views, missingFiles, conflicting } = installEnvironment({ topology, envDir: path.join(ROOT, 'env') });

if (missingFiles.length === topology.services.length && !usingRootEnv) {
  logger.warn('no Server/.env and no env/<service>.env files; copy .env.example to .env and fill it in');
} else if (missingFiles.length && !usingRootEnv) {
  logger.warn({ files: missingFiles.map((f) => path.relative(ROOT, f)) }, 'service env files not found; those services see only the real environment');
}
if (conflicting.length) {
  // Names only, never values. Each service still sees its own value; these are
  // just not published process-wide for libraries that read process.env directly.
  logger.info({ names: conflicting }, 'variables that differ between services stay scoped to each service');
}

// The gateway's view of CLIENT_URL / MANAGEMENT_URL: Server/.env (or the real
// environment) first, then GATEWAY__ overrides, then env/gateway.env.
const gatewayEnv = views[topology.services.find((s) => s.public).dir];
const allowedOrigins = resolveAllowedOrigins({
  CLIENT_URL: gatewayEnv.CLIENT_URL,
  MANAGEMENT_URL: gatewayEnv.MANAGEMENT_URL,
  MONOLITH_CORS_EXTRA_ORIGINS: process.env.MONOLITH_CORS_EXTRA_ORIGINS,
});
logger.info({ origins: allowedOrigins }, 'CORS allows these origins');

const pending = new Set(topology.services.map((s) => s.dir));
patchExpressListen(express, topology, {
  wrapPublic: (app) => withCorsGuard(app, allowedOrigins),
  onListening: (service) => {
    pending.delete(service.dir);
    logger.debug({ service: service.dir, host: service.host, port: service.listenPort }, 'listening');
    if (pending.size === 0) {
      logger.info({ port: topology.publicPort, services: topology.services.length }, 'monolith ready');
    }
  },
});

for (const service of topology.services) {
  const entry = path.join(ROOT, 'modules', service.dir, 'src', 'index.js');
  await import(pathToFileURL(entry).href);
}
