import { PrismaClient } from '@prisma/client';
import { COMMUNITY_EMAILS, isLocalDatabase, seedCommunity } from '../src/seed/seed-community';
import { seedDemo } from '../src/seed/seed-demo';

const prisma = new PrismaClient();

async function seed(): Promise<void> {
  await seedDemo(prisma);
  console.log('seed OK: demo@example.com');
  if (!isLocalDatabase(process.env.DATABASE_URL)) return;
  console.log(`community ${(await seedCommunity(prisma)) ? 'created' : 'was there already'}: ${COMMUNITY_EMAILS.join(', ')}`);
}

seed()
  .catch((e) => {
    console.error('seed failed:', e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
