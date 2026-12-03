/**
 * One-off after a change of the cleaning rules: `npm run news:resanitize -w backend` (production: `node dist/cli/resanitize-news.js`).
 * Cleans the stored article texts again; asks no page and no LLM, starts no server or job; can be repeated; prints only counts.
 */
import 'reflect-metadata';
import { resanitizeArticles } from '../modules/news/news-resanitize';
import { PrismaService } from '../prisma/prisma.service';

async function main(): Promise<void> {
  const prisma = new PrismaService();
  try {
    const r = await resanitizeArticles(prisma);
    console.log(`checked ${r.checked} · changed ${r.changed} · skipped ${r.skipped}`);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().then(
    () => process.exit(0),
    (e: Error) => {
      console.error(e.message);
      process.exit(1);
    },
  );
}
