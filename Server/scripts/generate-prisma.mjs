#!/usr/bin/env node
// Generate one Prisma client per copied schema, into modules/<service>/generated/prisma.
// Each service imports its own client as '#prisma/<service>' (see package.json "imports").
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const SERVER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const prismaCli = path.join(path.dirname(require.resolve('prisma/package.json')), 'build', 'index.js');

const schemas = fs.readdirSync(path.join(SERVER, 'modules'), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => path.join(SERVER, 'modules', d.name, 'prisma', 'schema.prisma'))
  .filter((f) => fs.existsSync(f));

if (!schemas.length) {
  console.error('No schemas under modules/. Run npm run sync first.');
  process.exit(1);
}

for (const schema of schemas) {
  const label = path.relative(SERVER, schema);
  const result = spawnSync(process.execPath, [prismaCli, 'generate', '--schema', schema], {
    cwd: SERVER,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    console.error(`prisma generate failed for ${label}\n${result.stdout}${result.stderr}`);
    process.exit(result.status ?? 1);
  }
  console.log(`generated ${label}`);
}
