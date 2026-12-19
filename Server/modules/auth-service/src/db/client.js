import { PrismaClient } from '#prisma/auth-service';

const prisma = new PrismaClient({
  log: globalThis.__monolithEnv["auth-service"].NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
});

export default prisma;
