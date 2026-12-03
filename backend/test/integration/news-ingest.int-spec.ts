import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { NewsIngestService } from '../../src/modules/news/news-ingest.service';
import { NEWS_PROVIDER } from '../../src/modules/news/news.types';
import type { MockNewsProvider } from '../../src/modules/news/providers/mock/mock-news.provider';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createTestApp } from '../helpers/app';

describe('news ingest (real test DB, mock feeds)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  const post = (path: string, body: object = {}) => http().post(`/api/v1/test/${path}`).send(body).expect(201);
  const ingest = () => app.get(NewsIngestService).run();
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
  const HOUR = 3_600_000;
  const item = (over: object = {}) => ({ title: 'One headline', link: 'https://x.test/one', description: 'Text.', publishedAt: ago(HOUR), ...over });
  const feed = (source: string, items: object[], error?: string) => post('news/feed', { source, items, ...(error ? { error } : {}) });
  const news = async () => (await http().get('/api/v1/health').expect(200)).body.data.sources.news;
  const empty = async () => {
    for (const f of ['coindesk', 'decrypt', 'theblock']) await feed(f, []);
  };

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await post('reset');
  });
  afterAll(async () => {
    await app.close();
  });

  it('stores all 48 fixture items once; the second run changes nothing; a reset does not ingest', async () => {
    expect(await prisma.newsArticle.count()).toBe(0);
    expect(await app.get(NewsIngestService).ageMs()).toBe(Infinity);
    expect(await ingest()).toEqual({ inserted: 48, updated: 0, skipped: 0, failedFeeds: [] });
    const before = await prisma.newsArticle.findMany({ orderBy: { id: 'asc' } });
    expect(await ingest()).toEqual({ inserted: 0, updated: 0, skipped: 48, failedFeeds: [] });
    expect(await prisma.newsArticle.findMany({ orderBy: { id: 'asc' } })).toEqual(before);
    expect(before.every((a) => a.aiStatus === 'PENDING' && a.url.startsWith('https://') && !a.url.includes('utm_') && !/[<>]/.test(a.sourceSummary))).toBe(true);
    expect(await app.get(NewsIngestService).ageMs()).toBeLessThan(60_000);
    expect(await news()).toMatchObject({ provider: 'mock', status: 'ok', lastErrorCode: null, lastSuccessAt: expect.any(String) });
  });

  it('dedupe: tracking parameters, the same headline within 24 h from any feed, too old', async () => {
    await empty();
    await feed('coindesk', [item(), item({ link: 'http://x.test/one?utm_source=rss#top', title: 'Other words' }), item({ title: 'Old', link: 'https://x.test/old', publishedAt: ago(31 * 24 * HOUR) })]);
    await feed('decrypt', [item({ title: 'ONE headline!', link: 'https://y.test/copy', publishedAt: ago(20 * HOUR) }), item({ title: 'One headline', link: 'https://y.test/later', publishedAt: ago(30 * HOUR) })]);
    expect(await ingest()).toMatchObject({ inserted: 2, updated: 0, skipped: 3 });
    expect((await prisma.newsArticle.findMany({ orderBy: { id: 'asc' } })).map((a) => [a.source, a.url])).toEqual([['coindesk', 'https://x.test/one'], ['decrypt', 'https://y.test/later']]);
  });

  it('a changed text goes back to PENDING without its AI data; the time and other feeds do not change it', async () => {
    await empty();
    await feed('coindesk', [item()]);
    await ingest();
    const a = (await prisma.newsArticle.findFirst())!;
    await prisma.newsArticle.update({ where: { id: a.id }, data: { aiStatus: 'DONE', aiAttempts: 2, aiContentHash: a.contentHash, titleVi: 'x', summaryVi: 'x', summaryEn: 'x', sentiment: 'NEUTRAL', aiModel: 'mock', aiAt: new Date(), coins: { create: { coingeckoId: 'bitcoin' } } } });
    await feed('decrypt', [item({ description: 'Another feed may not overwrite it.' })]);
    await feed('coindesk', [item({ publishedAt: ago(0) })]); // only the date moved
    expect(await ingest()).toMatchObject({ inserted: 0, updated: 0, skipped: 2 });
    await feed('coindesk', [item({ description: 'New text.', publishedAt: ago(0) })]);
    expect(await ingest()).toMatchObject({ updated: 1 });
    const b = await prisma.newsArticle.findUniqueOrThrow({ where: { id: a.id }, include: { coins: true } });
    expect(b).toMatchObject({ sourceSummary: 'New text.', publishedAt: a.publishedAt, aiStatus: 'PENDING', aiAttempts: 0, aiContentHash: null, titleVi: null, summaryVi: null, summaryEn: null, sentiment: null, aiModel: null, aiAt: null, coins: [] });
    expect(b.contentHash).not.toBe(a.contentHash);
  });

  it('a failing feed is named in /health and does not stop the others; it recovers', async () => {
    await feed('decrypt', [], 'HTTP_503');
    expect(await ingest()).toMatchObject({ inserted: 32, failedFeeds: ['decrypt:HTTP_503'] });
    expect(await news()).toMatchObject({ status: 'stale', lastErrorCode: 'decrypt:HTTP_503' });
    await feed('decrypt', [item()]);
    const res = await post('jobs/run', { job: 'news-ingest' });
    expect(res.body.data.status).toMatchObject({ status: 'ok', lastErrorCode: null });
    await post('sources/state', { source: 'news', failing: true, clearCache: true });
    expect(await ingest()).toMatchObject({ inserted: 0, failedFeeds: ['coindesk:HTTP_503', 'decrypt:HTTP_503', 'theblock:HTTP_503'] });
    expect((await news()).status).toBe('unavailable');
    expect((await http().get('/api/v1/health')).body.data.status).toBe('ok');
  });

  it('cache headers are only remembered after the items were stored; 304 stores nothing and is a success', async () => {
    const provider = app.get<MockNewsProvider>(NEWS_PROVIDER);
    const validators = { etag: '"v1"', lastModified: null };
    const one = { title: 'T', link: 'https://x.test/t', summary: 's', publishedAt: null };
    const spy = jest.spyOn(provider, 'fetchFeed').mockResolvedValueOnce({ notModified: false, items: [one], validators }).mockResolvedValue({ notModified: true });
    const create = jest.spyOn(prisma.newsArticle, 'create').mockRejectedValueOnce(new Error('db down') as never);
    try {
      await expect(ingest()).rejects.toThrow('db down');
      spy.mockClear();
      spy.mockResolvedValueOnce({ notModified: false, items: [one], validators });
      await ingest();
      expect(spy.mock.calls[0]).toEqual([expect.objectContaining({ id: 'coindesk' }), null]);
      spy.mockClear();
      expect(await ingest()).toEqual({ inserted: 0, updated: 0, skipped: 0, failedFeeds: [] });
      expect(spy.mock.calls[0]).toEqual([expect.objectContaining({ id: 'coindesk' }), validators]);
      expect((await news()).status).toBe('ok');
    } finally {
      spy.mockRestore();
      create.mockRestore();
    }
  });

  it('retention deletes articles older than 180 days; the feed endpoint checks its body', async () => {
    await ingest();
    const [a, b] = await prisma.newsArticle.findMany({ take: 2, orderBy: { id: 'asc' } });
    await prisma.newsArticle.update({ where: { id: a.id }, data: { publishedAt: new Date(Date.now() - 181 * 24 * HOUR) } });
    await prisma.newsArticle.update({ where: { id: b.id }, data: { publishedAt: new Date(Date.now() - 179 * 24 * HOUR) } });
    await post('jobs/run', { job: 'news-retention' });
    expect(await prisma.newsArticle.count()).toBe(47);
    expect(await prisma.newsArticle.findUnique({ where: { id: a.id } })).toBeNull();
    await http().post('/api/v1/test/news/feed').send({ source: 'nope', items: [] }).expect(404);
    await http().post('/api/v1/test/news/feed').send({ source: 'decrypt' }).expect(400);
    await http().post('/api/v1/test/news/feed').send({ source: 'decrypt', items: [{ title: 'no link' }] }).expect(400);
  });
});
