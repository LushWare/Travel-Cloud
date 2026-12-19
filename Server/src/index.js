// Monolith entry point: runs every service from Services/ (copied into
// modules/ by scripts/sync-from-services.mjs) inside this one process.
//
// Each service keeps its own Express app, its own Prisma client and its own
// view of the environment. The gateway is the only public listener; it proxies
// to the services' loopback ports exactly as it proxies to their containers,
// so routing, auth headers, CORS stripping and error shapes are unchanged.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import pino from 'pino';
import { MODULES } from '../monolith.config.js';
import { buildTopology, installEnvironment } from './env.js';
import { patchExpressListen } from './listen.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Monolith-level settings (PORT, NODE_ENV, MONOLITH_*). Anything set here acts
// like a real environment variable: it applies to every service.
dotenv.config({ path: path.join(ROOT, '.env') });

const logger = pino({ name: 'monolith', level: process.env.MONOLITH_LOG_LEVEL || 'info' });

const topology = buildTopology(MODULES, process.env);
const { missingFiles, conflicting } = installEnvironment({ topology, envDir: path.join(ROOT, 'env') });

if (missingFiles.length) {
  logger.warn({ files: missingFiles.map((f) => path.relative(ROOT, f)) }, 'service env files not found; those services see only the real environment');
}
if (conflicting.length) {
  // Names only, never values. Each service still sees its own value; these are
  // just not published process-wide for libraries that read process.env directly.
  logger.info({ names: conflicting }, 'variables that differ between services stay scoped to each service');
}

const pending = new Set(topology.services.map((s) => s.dir));
patchExpressListen(express, topology, {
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
