import { INestApplication } from '@nestjs/common';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import request from 'supertest';
import { sha256 } from '../../src/common/sha256';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createTestApp } from '../helpers/app';

/** news-ai-fixes §2: the one-time recovery of migration `news_ai_last_error`, run again on known rows. */
describe('migration news_ai_last_error: recovery of recently failed articles', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const dir = resolve(__dirname, '../../prisma/migrations');
  const sql = readFileSync(resolve(dir, readdirSync(dir).find((d) => d.endsWith('_news_ai_last_error'))!, 'migration.sql'), 'utf8');
  const recovery = /UPDATE "news_articles"[\s\S]*?;/.exec(sql)![0].replace(/;$/, '');
  const DAY = 86_400_000;

  const article = (n: number, aiStatus: 'PENDING' | 'DONE' | 'FAILED', daysAgo: number) =>
    prisma.newsArticle.create({
      data: {
        source: 'coindesk',
        url: `https://x.test/recovery-${n}`,
        title: `Recovery ${n}`,
        titleNormHash: sha256(`recovery ${n}`),
        sourceSummary: 'Text.',
        publishedAt: new Date(Date.now() - daysAgo * DAY),
        fetchedAt: new Date(),
        contentHash: sha256(`${n}`),
        aiStatus,
        aiAttempts: aiStatus === 'PENDING' ? 1 : 3,
        aiLastError: aiStatus === 'DONE' ? null : 'INVALID_RESPONSE:summaryEn.max',
      },
    });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    await request(app.getHttpServer()).post('/api/v1/test/reset').expect(201);
  });
  afterAll(async () => {
    await app.close();
  });

  it('FAILED in the last 14 days → PENDING with 0 attempts and no error; older, DONE and PENDING rows unchanged', async () => {
    await article(1, 'FAILED', 1);
    await article(2, 'FAILED', 13);
    await article(3, 'FAILED', 15);
    await article(4, 'DONE', 1);
    await article(5, 'PENDING', 1);
    expect(await prisma.$executeRawUnsafe(recovery)).toBe(2);
    const rows = await prisma.newsArticle.findMany({ orderBy: { id: 'asc' }, select: { aiStatus: true, aiAttempts: true, aiLastError: true } });
    expect(rows.map((r) => [r.aiStatus, r.aiAttempts, r.aiLastError])).toEqual([
      ['PENDING', 0, null],
      ['PENDING', 0, null],
      ['FAILED', 3, 'INVALID_RESPONSE:summaryEn.max'],
      ['DONE', 3, null],
      ['PENDING', 1, 'INVALID_RESPONSE:summaryEn.max'],
    ]);
    expect(await prisma.$executeRawUnsafe(recovery)).toBe(0); // nothing left to recover
  });
});
