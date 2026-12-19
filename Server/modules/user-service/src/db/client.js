import { PrismaClient } from '#prisma/user-service';
const prisma = new PrismaClient({ log: ['error'] });
export default prisma;
