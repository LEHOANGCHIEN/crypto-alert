import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { ARTICLE_PAGE_PROVIDER } from '../../src/modules/news/article-page.types';
import { NewsContentService } from '../../src/modules/news/news-content.service';
import { NewsEnrichService } from '../../src/modules/news/news-enrich.service';
import type { NewsArticleView } from '../../src/modules/news/news.service';
import type { MockArticleProvider } from '../../src/modules/news/providers/mock/mock-article.provider';
import { NewsMaintenanceService, RESANITIZE_MARKER } from '../../src/modules/news/news-maintenance.service';
import { resanitizeArticles } from '../../src/modules/news/news-resanitize';
import { sha256 } from '../../src/common/sha256';
import { SourceError } from '../../src/modules/sources/source.types';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createTestApp } from '../helpers/app';

const PAGE = 'https://www.coindesk.com/mock/pages/network-upgrade';
const FEED_TEXT = `<p>Example</p>${'<p>The full text came with the feed, so nobody has to ask for the page of this article. </p>'.repeat(12)}<script>window.hacked=1</script>`;

describe('article full text (real test DB, mock feeds and pages)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  const post = (path: string, body: object = {}) => http().post(`/api/v1/test/${path}`).send(body).expect(201);
  const job = (name: string) => post('jobs/run', { job: name });
  const content = () => app.get(NewsContentService).run();
  const pages = () => app.get<MockArticleProvider>(ARTICLE_PAGE_PROVIDER);
  const fetched = async () => (await http().get('/api/v1/test/news/content-calls').expect(200)).body.data.urls as string[];
  const counts = async () => (await http().get('/api/v1/health').expect(200)).body.data.sources.news.content;
  const view = async (id: number): Promise<NewsArticleView> => (await http().get(`/api/v1/news/${id}`).expect(200)).body.data;
  const item = (title: string, link: string, over: object = {}) => ({ title, link, description: `Summary of ${title}.`, publishedAt: new Date(Date.now() - 3_600_000).toISOString(), ...over });
  const only = async (...items: object[]) => {
    for (const source of ['decrypt', 'theblock']) await post('news/feed', { source, items: [] });
    await post('news/feed', { source: 'coindesk', items });
    await job('news-ingest');
  };
  const enrich = () => app.get(NewsEnrichService).run();
  const sent = async () => {
    const { counts, payloads } = (await http().get('/api/v1/test/ai/calls').expect(200)).body.data as { counts: Record<string, number>; payloads: { input: string }[] };
    return { requests: counts['news-enrich'], last: payloads.length === 0 ? [] : (JSON.parse(payloads.at(-1)!.input) as Record<string, unknown>[]) };
  };
  const row = (url: string) => prisma.newsArticle.findUniqueOrThrow({ where: { url } });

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

  it('a page is asked once, extracted, sanitized and served; a blocked page or a teaser is final', async () => {
    await only(item('Ethereum network upgrade passes its final test', PAGE), item('Blocked', 'https://www.coindesk.com/blocked'), item('Teaser', 'https://www.coindesk.com/mock/pages/teaser'));
    expect(await counts()).toEqual({ pending: 3, ok: 0, unavailable: 0, failed: 0 });
    expect(await app.get(NewsContentService).hasWork()).toBe(true);
    expect(await fetched()).toEqual([]); // not at ingest
    expect(await content()).toEqual({ ok: 1, unavailable: 2, failed: 0 });
    expect(await counts()).toEqual({ pending: 0, ok: 1, unavailable: 2, failed: 0 });
    expect(await fetched()).toHaveLength(3);

    expect(await content()).toEqual({ ok: 0, unavailable: 0, failed: 0 });
    await job('news-ingest');
    expect(await app.get(NewsContentService).hasWork()).toBe(false);
    const a = await row(PAGE);
    const v = await view(a.id);
    await view(a.id);
    expect(await fetched()).toHaveLength(3); // no second request: not by the job, not by a page view

    expect(v.contentStatus).toBe('ok');
    expect(v.contentHtml).toMatch(/^<figure>\s*<img src="https:\/\/www\.coindesk\.com\/mock\/pages\/validators\.jpg"/); // the repeated title is gone
    expect(v.contentHtml).toContain('<li>Validators need the new client version before the upgrade.</li>');
    expect(v.contentHtml).not.toMatch(/<(?:script|style|iframe|form|svg|input|button)|\son\w+=|style=|javascript:|Subscribe|Newsletters|All rights/i);
    expect(a).toMatchObject({ contentAttempts: 1, contentFetchedAt: expect.any(Date), aiStatus: 'PENDING', aiInputHash: expect.any(String) });
    expect(a.aiInputHash).not.toBe(a.contentHash);
    const blocked = await row('https://www.coindesk.com/blocked');
    expect(blocked.aiInputHash).toBeNull();
    expect(await view(blocked.id)).toMatchObject({ contentStatus: 'unavailable', contentHtml: null, keyPoints: { vi: [], en: [] } });
    expect((await http().get('/api/v1/news')).body.data.items[0]).not.toHaveProperty('contentHtml');
  });

  it('a network failure is tried once more, then it is final; the second try can succeed', async () => {
    const spy = jest.spyOn(pages(), 'fetchPage').mockRejectedValue(new SourceError('HTTP_503'));
    try {
      await only(item('One', 'https://www.coindesk.com/one'));
      expect(await content()).toEqual({ ok: 0, unavailable: 0, failed: 1 });
      expect(await counts()).toEqual({ pending: 0, ok: 0, unavailable: 0, failed: 1 });
      expect(await content()).toEqual({ ok: 0, unavailable: 1, failed: 0 });
      expect(await content()).toEqual({ ok: 0, unavailable: 0, failed: 0 });
      expect(spy).toHaveBeenCalledTimes(2);

      await only(item('Two', PAGE));
      expect(await content()).toMatchObject({ failed: 1 });
      spy.mockRestore();
      expect(await content()).toMatchObject({ ok: 1 });
      expect(await row(PAGE)).toMatchObject({ contentStatus: 'OK', contentAttempts: 2 });
    } finally {
      spy.mockRestore();
    }
  });

  it('text of the feed is used without asking the page, also for an article that still waits; a short one is not enough', async () => {
    await only(item('With text', 'https://www.coindesk.com/with', { content: FEED_TEXT }), item('Waiting', 'https://www.coindesk.com/waiting', { content: '<p>Short.</p>' }));
    expect(await counts()).toMatchObject({ ok: 1, pending: 1 });
    await only(item('Waiting', 'https://www.coindesk.com/waiting', { content: FEED_TEXT }));
    expect(await content()).toEqual({ ok: 0, unavailable: 0, failed: 0 });
    expect(await fetched()).toEqual([]);
    const a = await row('https://www.coindesk.com/with');
    expect(a).toMatchObject({ contentStatus: 'OK', contentAttempts: 0 });
    expect(a.contentHtml).not.toContain('script');
    expect(await row('https://www.coindesk.com/waiting')).toMatchObject({ contentStatus: 'OK', contentAttempts: 0 });
  });

  it('20 pages per run, newest first', async () => {
    await job('news-ingest');
    expect(await content()).toEqual({ ok: 0, unavailable: 20, failed: 0 });
    const decided = (await prisma.newsArticle.findMany({ orderBy: { publishedAt: 'desc' } })).map((a) => a.contentStatus);
    expect(decided).toEqual(decided.map((_, i) => (i < 20 ? 'UNAVAILABLE' : 'PENDING')));
  });

  describe('AI text from the full text', () => {
    it('made once from at most 6,000 characters of the text, with key points; a second run of all jobs costs nothing', async () => {
      const long = `<p>First words.</p>${'<p>Bitcoin holders read a long report about the market today. </p>'.repeat(200)}`;
      await only(item('Long', 'https://www.coindesk.com/long', { content: long }), item('Blocked', 'https://www.coindesk.com/blocked'));
      await content();
      expect(await enrich()).toEqual({ enriched: 2, failed: 0, requests: 1, stoppedBy: null });
      const { last } = await sent();
      const text = last.find((a) => a.title === 'Long')!;
      expect(Object.keys(text)).toEqual(['id', 'title', 'text']);
      expect((text.text as string).startsWith('First words.')).toBe(true);
      expect((text.text as string).length).toBeLessThanOrEqual(6_000);
      expect((text.text as string).length).toBeGreaterThan(5_900);
      expect(text.text).not.toMatch(/[<>]/);
      expect(last.find((a) => a.title === 'Blocked')).toEqual({ id: expect.any(Number), title: 'Blocked', summary: 'Summary of Blocked.' });

      const a = await row('https://www.coindesk.com/long');
      expect(a).toMatchObject({ aiStatus: 'DONE', aiContentHash: a.aiInputHash });
      const v = await view(a.id);
      expect(v.keyPoints.vi.length).toBeGreaterThanOrEqual(3);
      expect(v.keyPoints.en).toHaveLength(v.keyPoints.vi.length);
      expect(v.summaryVi!.length).toBeGreaterThan(400);
      expect((await view((await row('https://www.coindesk.com/blocked')).id)).keyPoints).toEqual({ vi: [], en: [] });

      await job('news-ingest');
      await content();
      expect(await enrich()).toMatchObject({ requests: 0 });
      expect((await sent()).requests).toBe(1);
    });

    it('waits 30 minutes for the text, then uses the summary; the text that arrives later is read exactly once', async () => {
      await only(item('Late', PAGE));
      expect(await enrich()).toMatchObject({ requests: 0 });
      await prisma.newsArticle.updateMany({ data: { fetchedAt: new Date(Date.now() - 29 * 60_000) } });
      expect(await app.get(NewsEnrichService).hasWork()).toBe(false);
      await prisma.newsArticle.updateMany({ data: { fetchedAt: new Date(Date.now() - 31 * 60_000) } });
      expect(await enrich()).toMatchObject({ enriched: 1 });
      expect((await sent()).last).toEqual([{ id: expect.any(Number), title: 'Late', summary: 'Summary of Late.' }]);
      const before = await row(PAGE);
      expect(before).toMatchObject({ aiStatus: 'DONE', contentStatus: 'PENDING', keyPointsVi: [] });

      expect(await content()).toMatchObject({ ok: 1 });
      expect((await view(before.id)).summaryVi).toBe(before.summaryVi); // the old text stays until the new one is ready
      expect(await enrich()).toMatchObject({ enriched: 1, requests: 1 });
      expect((await sent()).last[0]).toHaveProperty('text');
      expect((await row(PAGE)).keyPointsVi.length).toBeGreaterThanOrEqual(3);
      expect(await enrich()).toMatchObject({ requests: 0 });
      expect((await sent()).requests).toBe(2);
    });

    it('a new summary in the feed changes nothing for an article with full text; a new title does', async () => {
      const url = 'https://www.coindesk.com/with';
      await only(item('With text', url, { content: FEED_TEXT }));
      await enrich();
      const before = await row(url);
      await only(item('With text', url, { content: FEED_TEXT, description: 'Another summary.' }));
      expect(await row(url)).toMatchObject({ sourceSummary: 'Another summary.', aiStatus: 'DONE', summaryVi: before.summaryVi, keyPointsVi: before.keyPointsVi });
      expect(await enrich()).toMatchObject({ requests: 0 });

      await only(item('With a new title', url, { content: FEED_TEXT }));
      expect(await row(url)).toMatchObject({ contentStatus: 'OK', contentHtml: before.contentHtml, aiStatus: 'PENDING', titleVi: null, summaryVi: null, keyPointsVi: [], keyPointsEn: [] });
      expect(await enrich()).toMatchObject({ enriched: 1, requests: 1 });
      expect((await sent()).last[0]).toMatchObject({ title: 'With a new title', text: expect.any(String) });
    });

    it('the text arrives while its summary is being sent: the answer is dropped and the text is read next', async () => {
      await only(item('Late', PAGE));
      await prisma.newsArticle.updateMany({ data: { fetchedAt: new Date(Date.now() - 31 * 60_000) } });
      const service = app.get(NewsEnrichService);
      const ai = (service as unknown as { ai: { generate: (...a: unknown[]) => Promise<unknown> } }).ai;
      const original = ai.generate.bind(ai);
      const spy = jest.spyOn(ai, 'generate').mockImplementationOnce(async (...args) => {
        const answer = await original(...args);
        await content();
        return answer;
      });
      try {
        await service.run();
        expect(await row(PAGE)).toMatchObject({ contentStatus: 'OK', aiStatus: 'PENDING', aiAttempts: 0, summaryVi: null });
        await service.run();
        expect(await row(PAGE)).toMatchObject({ aiStatus: 'DONE', aiAttempts: 1 });
      } finally {
        spy.mockRestore();
      }
    });
  });

  it('news:resanitize cleans the stored texts again: once, without a request, an LLM call or a new hash', async () => {
    const url = 'https://www.coindesk.com/with';
    await only(item('With text', url, { content: FEED_TEXT }), item('Clean', PAGE), item('Blocked', 'https://www.coindesk.com/blocked'));
    await content();
    await enrich();
    const clean = (await row(url)).contentHtml!;
    const ad = '<h4>Did you know?</h4><p>Go long or short with your Decrypt Money Account.</p>';
    await prisma.newsArticle.update({ where: { url }, data: { contentHtml: `<p>quantum\u2010resistant</p>${ad}${clean}` } }); // as an older version stored it
    const [before, untouched, calls, asked] = [await row(url), await row(PAGE), await sent(), await fetched()];

    expect(await resanitizeArticles(prisma)).toEqual({ checked: 2, changed: 1, skipped: 0 });
    const contentHtml = `<p>quantum-resistant</p>${clean}`;
    expect(await row(url)).toEqual({ ...before, contentHtml }); // every other column, with all hashes, is the same
    expect(await row(PAGE)).toEqual(untouched);
    expect(await resanitizeArticles(prisma)).toEqual({ checked: 2, changed: 0, skipped: 0 });

    // Later jobs and a new summary in the feed do not enrich it again.
    expect(await enrich()).toMatchObject({ requests: 0 });
    await only(item('With text', url, { content: FEED_TEXT, description: 'Another summary.' }));
    expect(await enrich()).toMatchObject({ requests: 0 });
    expect(await row(url)).toMatchObject({ contentHtml, aiStatus: 'DONE', summaryVi: before.summaryVi });
    expect((await sent()).requests).toBe(calls.requests);
    expect(await fetched()).toEqual(asked);
  });

  it('startup maintenance strips a stored publisher header once per database (marker), translation included, without AI or pages', async () => {
    const url = 'https://www.coindesk.com/with';
    await only(item('With text', url, { content: FEED_TEXT }));
    await content();
    const clean = (await row(url)).contentHtml!;
    const header = (title: string) => `<p><a href="https://www.coindesk.com/">CoinDesk</a><br />\n<img src="https://www.coindesk.com/cover.jpg" alt="" loading="lazy" referrerpolicy="no-referrer" /><br />\n<a href="${url}" target="_blank" rel="noopener noreferrer nofollow">${title}</a></p>\n`;
    const cover = '<p><img src="https://www.coindesk.com/cover.jpg" alt="" loading="lazy" referrerpolicy="no-referrer" /></p>\n';
    const old = `${header('With text')}${clean}`; // as the older rules stored it
    const oldVi = `${header('Có văn bản')}<p>[vi] Bản dịch.</p>`;
    await prisma.newsArticle.update({ where: { url }, data: { contentHtml: old, titleVi: 'Có văn bản', contentHtmlVi: oldVi, contentViHash: sha256(old) } });
    await prisma.appMarker.deleteMany({ where: { key: RESANITIZE_MARKER } });
    const [before, calls, asked] = [await row(url), await sent(), await fetched()];
    const maintenance = app.get(NewsMaintenanceService);

    expect(await maintenance.runOnce()).toEqual({ checked: 1, changed: 1, skipped: 0 });
    const after = await row(url);
    expect(after).toEqual({ ...before, contentHtml: `${cover}${clean}`, contentHtmlVi: `${cover}<p>[vi] Bản dịch.</p>`, contentViHash: sha256(`${cover}${clean}`) });
    expect(await prisma.appMarker.findUnique({ where: { key: RESANITIZE_MARKER } })).toMatchObject({ key: RESANITIZE_MARKER });

    await prisma.newsArticle.update({ where: { url }, data: { contentHtml: old } });
    expect(await maintenance.runOnce()).toBeNull(); // once per database
    expect((await row(url)).contentHtml).toBe(old);
    expect((await sent()).requests).toBe(calls.requests);
    expect(await fetched()).toEqual(asked);
    await prisma.appMarker.deleteMany({ where: { key: RESANITIZE_MARKER } });
  });

  it('NEWS_FULLTEXT=off: nothing is asked and a stored text is not served', async () => {
    await only(item('One', PAGE), item('Two', 'https://www.coindesk.com/two'));
    await content();
    await only(item('Three', 'https://www.coindesk.com/three', { content: FEED_TEXT }));
    const { id } = await row(PAGE);
    expect((await view(id)).contentStatus).toBe('ok');
    const before = await fetched();
    const provider = pages() as unknown as { name: string };
    provider.name = 'off';
    try {
      expect(await view(id)).toMatchObject({ contentStatus: 'unavailable', contentHtml: null });
      await only(item('Four', 'https://www.coindesk.com/four', { content: FEED_TEXT }));
      expect((await row('https://www.coindesk.com/four')).contentStatus).toBe('PENDING');
      expect(await app.get(NewsContentService).hasWork()).toBe(false);
      expect(await content()).toEqual({ ok: 0, unavailable: 0, failed: 0 });
      expect(await fetched()).toEqual(before);
    } finally {
      provider.name = 'mock';
    }
  });
});
