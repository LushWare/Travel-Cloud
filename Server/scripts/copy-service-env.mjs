#!/usr/bin/env node
// Copy each service's local .env from Services/<service>/.env to
// Server/env/<service>.env, so every module in the monolith sees exactly the
// variables it sees as a microservice. Prints file names only, never values.
//
//   node scripts/copy-service-env.mjs           copy files that are not there yet
//   node scripts/copy-service-env.mjs --force   overwrite existing copies
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODULES } from '../monolith.config.js';

const SERVER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVICES = path.resolve(SERVER, '..', 'Services');
const force = process.argv.includes('--force');

fs.mkdirSync(path.join(SERVER, 'env'), { recursive: true });
const result = { copied: [], kept: [], missing: [] };

for (const { dir } of MODULES) {
  const from = path.join(SERVICES, dir, '.env');
  const to = path.join(SERVER, 'env', `${dir}.env`);
  if (!fs.existsSync(from)) { result.missing.push(`Services/${dir}/.env`); continue; }
  if (fs.existsSync(to) && !force) { result.kept.push(`env/${dir}.env`); continue; }
  fs.copyFileSync(from, to);
  result.copied.push(`env/${dir}.env`);
}

console.log(`copied: ${result.copied.length ? result.copied.join(', ') : 'none'}`);
if (result.kept.length) console.log(`already present (use --force to overwrite): ${result.kept.join(', ')}`);
if (result.missing.length) console.log(`no source file: ${result.missing.join(', ')}`);
