import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { ARTICLE_PAGE_PROVIDER } from '../../src/modules/news/article-page.types';
import { NewsContentService } from '../../src/modules/news/news-content.service';
import type { NewsArticleView } from '../../src/modules/news/news.service';
import type { MockArticleProvider } from '../../src/modules/news/providers/mock/mock-article.provider';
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
