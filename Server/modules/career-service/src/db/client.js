import { PrismaClient } from '#prisma/career-service';
const prisma = new PrismaClient({ log: ['error'] });
export default prisma;
