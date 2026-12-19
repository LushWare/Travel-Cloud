import { PrismaClient } from '#prisma/booking-service';
const prisma = new PrismaClient({ log: ['error'] });
export default prisma;
