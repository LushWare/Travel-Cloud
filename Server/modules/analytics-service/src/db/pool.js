import pg from 'pg';
const { Pool } = pg;

const pool = new Pool({ connectionString: globalThis.__monolithEnv["analytics-service"].DATABASE_URL });
export default pool;
