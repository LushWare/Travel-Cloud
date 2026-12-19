import { PrismaClient } from '#prisma/assistant-service';
const prisma = new PrismaClient({ log: ['error'] });
export default prisma;
