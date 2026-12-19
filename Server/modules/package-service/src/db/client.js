import { PrismaClient } from '#prisma/package-service';
const prisma = new PrismaClient({ log: ['error'] });
export default prisma;
