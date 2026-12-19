import { PrismaClient } from '#prisma/billing-service';
const prisma = new PrismaClient({ log: ['error'] });
export default prisma;
