import { PrismaClient } from '#prisma/voice-service';
const prisma = new PrismaClient({ log: ['error'] });
export default prisma;
