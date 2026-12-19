import { PrismaClient } from '#prisma/flight-service';
const prisma = new PrismaClient({ log: ['error'] });
export default prisma;
