import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { sha256 } from '../../src/common/sha256';
import { AiService } from '../../src/modules/ai/ai.service';
import { NewsContentService } from '../../src/modules/news/news-content.service';
import { resanitizeArticles } from '../../src/modules/news/news-resanitize';
import { NewsTranslateService, TRANSLATIONS_PER_HOUR } from '../../src/modules/news/news-translate.service';
import type { NewsArticleView } from '../../src/modules/news/news.service';
import { ResettableThrottlerStorage } from '../../src/modules/rate-limit/rate-limit.module';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createTestApp } from '../helpers/app';
import { addUser, type TestUser } from '../helpers/community';

const LINK = 'https://www.coindesk.com/research/report';
const paragraph = (i: number) => `<p>Paragraph ${i}: Bitcoin miners kept most of their coins this week, and the report explains why the cost of power matters more than the price.</p>`;
const ARTICLE = `${Array.from({ length: 8 }, (_, i) => paragraph(i)).join('')}<p>See <a href="${LINK}">the full report</a>.</p>`;
/** Two requests of ≤ 6,000 characters. */
const LONG = Array.from({ length: 60 }, (_, i) => paragraph(i)).join('');

describe('news translation on demand (real test DB, mock LLM)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let alice: TestUser;
  let bob: TestUser;
  const http = () => request(app.getHttpServer());
  const post = (path: string, body: object = {}) => http().post(`/api/v1/test/${path}`).send(body).expect(201);
  const view = async (id: number): Promise<NewsArticleView> => (await http().get(`/api/v1/news/${id}`).expect(200)).body.data;
  const translate = (id: number, user: TestUser | null) => {
    const req = http().post(`/api/v1/news/${id}/translate`);
    return user ? req.set(user.auth) : req;
  };
  const calls = async () => (await http().get('/api/v1/test/ai/calls').expect(200)).body.data.counts['news-translate'] as number;
  const ingest = async (...items: { title: string; content: string }[]): Promise<number[]> => {
    for (const source of ['decrypt', 'theblock']) await post('news/feed', { source, items: [] });
    const at = new Date(Date.now() - 3_600_000).toISOString();
    await post('news/feed', { source: 'coindesk', items: items.map((it, i) => ({ title: it.title, link: `https://www.coindesk.com/mock/t${i}`, description: 'Short.', content: it.content, publishedAt: at })) });
    await post('jobs/run', { job: 'news-ingest' });
    const rows = await prisma.newsArticle.findMany({ orderBy: { url: 'asc' }, select: { id: true, contentStatus: true } });
    expect(rows.map((r) => r.contentStatus)).toEqual(items.map(() => 'OK'));
    return rows.map((r) => r.id);
  };

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await post('reset');
    alice = await addUser(app, 'alice');
    bob = await addUser(app, 'bob');
  });
  afterAll(async () => {
    await app.close();
  });

  it('the migration added the four nullable columns', async () => {
    const cols = await prisma.$queryRaw<{ column_name: string; data_type: string; is_nullable: string }[]>`
      SELECT column_name, data_type, is_nullable FROM information_schema.columns
      WHERE table_name = 'news_articles' AND column_name LIKE 'content_%vi%' ORDER BY column_name`;
    expect(cols).toEqual([
      { column_name: 'content_html_vi', data_type: 'text', is_nullable: 'YES' },
      { column_name: 'content_vi_at', data_type: 'timestamp with time zone', is_nullable: 'YES' },
      { column_name: 'content_vi_hash', data_type: 'character', is_nullable: 'YES' },
      { column_name: 'content_vi_model', data_type: 'character varying', is_nullable: 'YES' },
    ]);
  });

  it('a user translates once; the article page then serves it, and nobody pays again', async () => {
    const [id] = await ingest({ title: 'Miners keep their coins', content: ARTICLE });
    expect(await view(id)).toMatchObject({ contentStatus: 'ok', contentHtmlVi: null, translatable: true });
    expect((await translate(id, null).expect(401)).body.error.code).toBe('UNAUTHENTICATED');
    const res = await translate(id, alice).expect(200);
    const vi = res.body.data.contentHtmlVi as string;
    expect(Object.keys(res.body.data)).toEqual(['contentHtmlVi', 'titleVi']);
    expect(res.body.data.titleVi).toBe('[vi] Miners keep their coins'); // no Vietnamese title yet: set by the same call (news-ai-fixes §3)
    expect(vi).toContain('<p>[vi] Paragraph 0: Bitcoin miners');
    expect(vi).toContain(`<a href="${LINK}" target="_blank" rel="noopener noreferrer nofollow">[vi] the full report</a>`);
    const row = await prisma.newsArticle.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ contentHtmlVi: vi, contentViHash: sha256(row.contentHtml!), contentViModel: 'mock', contentViAt: expect.any(Date), titleVi: '[vi] Miners keep their coins' });
    expect(await calls()).toBe(1);

    expect((await view(id)).contentHtmlVi).toBe(vi);
    expect((await translate(id, bob).expect(200)).body.data).toEqual({ contentHtmlVi: vi, titleVi: '[vi] Miners keep their coins' });
    expect(await calls()).toBe(1);
    expect((await translate(999_999, alice).expect(404)).body.error.code).toBe('NEWS_NOT_FOUND');
  });

  it('two server instances translating the same article at once share one provider call (advisory lock)', async () => {
    const [id] = await ingest({ title: 'Miners keep their coins', content: ARTICLE });
    const other = new NewsTranslateService(prisma, app.get(AiService), app.get(NewsContentService), new ResettableThrottlerStorage());
    const [a, b] = await Promise.all([app.get(NewsTranslateService).translate(id, alice.id), other.translate(id, bob.id)]);
    expect(a).toEqual(b);
    expect(await calls()).toBe(1);
  });

  it('a translation of an older text is not served; the next click translates the new text, once', async () => {
    const [id] = await ingest({ title: 'Miners keep their coins', content: ARTICLE });
    await translate(id, alice).expect(200);
    const row = await prisma.newsArticle.findUniqueOrThrow({ where: { id } });
    await prisma.newsArticle.update({ where: { id }, data: { contentHtml: row.contentHtml!.replace('Paragraph 0', 'Paragraph zero') } });
    expect((await view(id)).contentHtmlVi).toBeNull();
    expect((await translate(id, bob).expect(200)).body.data.contentHtmlVi).toContain('[vi] Paragraph zero');
    await translate(id, alice).expect(200);
    expect(await calls()).toBe(2);
  });

  it('budget: all requests are paid before the first; 0 switches the button off; AI off too', async () => {
    const [long, short] = await ingest({ title: 'A long article about miners', content: LONG }, { title: 'Miners keep their coins', content: ARTICLE });
    await post('ai/budget', { key: 'llm:news-translate', limit: 1 });
    expect((await translate(long, alice).expect(503)).body.error.code).toBe('AI_BUDGET_EXHAUSTED');
    expect(await calls()).toBe(0);
    await translate(short, alice).expect(200); // the one unit is still there
    expect(await calls()).toBe(1);

    await post('ai/budget', { key: 'llm:news-translate', limit: 0 });
    expect(await view(long)).toMatchObject({ translatable: false, contentHtmlVi: null });
    expect((await view(short)).contentHtmlVi).not.toBeNull(); // stored results stay in use
    expect((await translate(long, alice).expect(409)).body.error.code).toBe('NEWS_NOT_TRANSLATABLE');
    await post('ai/budget', { key: 'llm:news-translate', limit: 60 });
    await post('ai/enabled', { enabled: false });
    expect((await view(long)).translatable).toBe(false);
    expect((await translate(long, alice).expect(409)).body.error.code).toBe('NEWS_NOT_TRANSLATABLE');
    expect(await calls()).toBe(1);
  });

  it('an answer that changes a tag or a link is not stored; the rate limit counts attempts per user with Retry-After', async () => {
    const [id] = await ingest({ title: 'Miners keep their coins', content: ARTICLE });
    for (const mode of ['html', 'link']) {
      await post('ai/fail-next', { task: 'news-translate', count: 1, mode });
      expect((await translate(id, alice).expect(503)).body.error.code).toBe('AI_UNAVAILABLE');
      expect((await view(id)).contentHtmlVi).toBeNull();
    }
    await post('ai/fail-next', { task: 'news-translate', count: TRANSLATIONS_PER_HOUR, mode: 'error' });
    for (let i = 2; i < TRANSLATIONS_PER_HOUR; i++) await translate(id, alice).expect(503);
    const limited = await translate(id, alice).expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    expect(await calls()).toBe(TRANSLATIONS_PER_HOUR);
    await translate(id, bob).expect(503); // the queued failures are not used up yet; bob has his own bucket
  });

  it('a translation without Vietnamese diacritics (text or title) is not stored; it is invalid output like a changed tag (vi-diacritics §3)', async () => {
    const [id, idTitle] = await ingest({ title: 'Miners keep their coins', content: `[[no-diacritics]]${ARTICLE}` }, { title: 'Second [[no-diacritics]] article', content: ARTICLE });
    expect((await translate(id, alice).expect(503)).body.error.code).toBe('AI_UNAVAILABLE'); // the text lacks diacritics
    expect(await prisma.newsArticle.findUniqueOrThrow({ where: { id }, select: { contentHtmlVi: true, titleVi: true } })).toEqual({ contentHtmlVi: null, titleVi: null });
    expect((await translate(idTitle, alice).expect(503)).body.error.code).toBe('AI_UNAVAILABLE'); // only the title lacks them
    expect(await prisma.newsArticle.findUniqueOrThrow({ where: { id: idTitle }, select: { contentHtmlVi: true, titleVi: true } })).toEqual({ contentHtmlVi: null, titleVi: null });
    expect(await calls()).toBe(2); // each try is a provider call and counts for the user limit as an invalid answer does today
  });

  it('news:resanitize cleans the translation too and keeps a valid one valid; a stale one is left alone', async () => {
    const [id, stale] = await ingest({ title: 'Miners keep their coins', content: ARTICLE }, { title: 'Another article on miners', content: ARTICLE.replace('Paragraph 1', 'Paragraph one') });
    await translate(id, alice).expect(200);
    const clean = await prisma.newsArticle.findUniqueOrThrow({ where: { id } });
    // As if they were stored under older cleaning rules.
    const dirty = (html: string) => html.replace('<p>', '<p onclick="window.hacked=1">');
    await prisma.newsArticle.update({ where: { id }, data: { contentHtml: dirty(clean.contentHtml!), contentHtmlVi: dirty(clean.contentHtmlVi!), contentViHash: sha256(dirty(clean.contentHtml!)) } });
    await prisma.newsArticle.update({ where: { id: stale }, data: { contentHtmlVi: '<p>cũ</p>', contentViHash: sha256('<p>old</p>') } });

    expect(await resanitizeArticles(prisma)).toEqual({ checked: 2, changed: 1, skipped: 0 });
    const after = await prisma.newsArticle.findUniqueOrThrow({ where: { id } });
    expect(after).toMatchObject({ contentHtml: clean.contentHtml, contentHtmlVi: clean.contentHtmlVi, contentViHash: sha256(clean.contentHtml!) });
    expect((await view(id)).contentHtmlVi).toBe(clean.contentHtmlVi);
    expect(await prisma.newsArticle.findUniqueOrThrow({ where: { id: stale } })).toMatchObject({ contentHtmlVi: '<p>cũ</p>', contentViHash: sha256('<p>old</p>') });
    expect(await resanitizeArticles(prisma)).toEqual({ checked: 2, changed: 0, skipped: 0 });
    expect(await calls()).toBe(1);
  });
});
