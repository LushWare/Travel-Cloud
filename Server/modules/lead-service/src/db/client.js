import { PrismaClient } from '#prisma/lead-service';
const prisma = new PrismaClient({ log: ['error'] });
export default prisma;
