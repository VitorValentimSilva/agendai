/** `npm run db:seed` — recreates the demo data (deletes the demo business's existing data). */
import { PrismaClient } from '@prisma/client';
import { resetDemo } from './demo-data.js';

const prisma = new PrismaClient();
try {
  const summary = await resetDemo(prisma);
  console.log('✔ Dados de demonstração criados:', summary);
} finally {
  await prisma.$disconnect();
}
