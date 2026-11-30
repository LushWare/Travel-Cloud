import { PrismaClient } from './user-service/node_modules/@prisma/client/index.js';
import { requireDatabaseUrl } from './database-url.mjs';

const DB_URL = requireDatabaseUrl('grant-admin-page-permissions.mjs');
const COMMIT = process.argv.includes('--commit');

const db = new PrismaClient({ datasources: { db: { url: DB_URL } } });

const PAGE_GRANTS = ['view_dashboard', 'manage_flights', 'manage_hotels', 'view_ai_insights'];

async function main() {
  console.log(`${COMMIT ? 'Granting' : 'DRY RUN — would grant'} page permissions to admins...\n`);
  const admins = await db.user.findMany({
    where: { role: 'admin', isSuperAdmin: false },
    select: { id: true, email: true, permissions: true },
  });

  let changed = 0;
  for (const admin of admins) {
    const current = admin.permissions || [];
    const added = PAGE_GRANTS.filter((p) => !current.includes(p));
    if (added.length === 0) {
      console.log(`  =  ${admin.email} (already granted)`);
      continue;
    }
    changed += 1;
    if (COMMIT) {
      await db.user.update({ where: { id: admin.id }, data: { permissions: [...current, ...added] } });
    }
    console.log(`  ${COMMIT ? '✓' : '~'}  ${admin.email} → +${added.join(',')}`);
  }
  console.log(`\n${changed} of ${admins.length} admin(s) ${COMMIT ? 'updated' : 'would change'}.`);
  if (!COMMIT && changed > 0) console.log('Re-run with --commit to apply.');
}

main().catch((err) => { console.error(err); process.exitCode = 1; }).finally(() => db.$disconnect());
