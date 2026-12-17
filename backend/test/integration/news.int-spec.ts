import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { sha256 } from '../../src/common/sha256';
import { QueryEmbeddingService } from '../../src/modules/ai/query-embedding.service';
import { NewsEmbedService } from '../../src/modules/news/news-embed.service';
import { NewsEnrichService } from '../../src/modules/news/news-enrich.service';
import { NewsService, type NewsArticleView, type NewsList } from '../../src/modules/news/news.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createTestApp } from '../helpers/app';

/** Fixtures: 3 mock feeds × 16 items; the Firedancer cluster has a known order (mock-news.provider.spec.ts). */
const QUERY = 'solana firedancer validator client';
const FIREDANCER = [
  'Solana Firedancer validator client goes live on mainnet',
  'Second Solana validator client Firedancer passes its first week on mainnet',
  'Solana validators vote on faster blocks for the Firedancer client',
  'Firedancer client wins a share of Solana block production',
  'Solana funds prepare staking rewards for investors',
];
const HOUR = 3_600_000;

describe('news enrichment, embeddings and API (real test DB, mock feeds and LLM)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  const post = (path: string, body: object = {}) => http().post(`/api/v1/test/${path}`).send(body).expect(201);
  const job = (name: string) => post('jobs/run', { job: name });
  const enrich = () => app.get(NewsEnrichService).run();
  const embed = () => app.get(NewsEmbedService).run();
  const calls = async () => (await http().get('/api/v1/test/ai/calls').expect(200)).body.data as { counts: Record<string, number>; payloads: { task: string; input: string }[] };
  const list = async (query: object = {}, token?: string): Promise<NewsList> => {
    const req = http().get('/api/v1/news').query(query);
    if (token) req.set('Authorization', `Bearer ${token}`);
    return (await req.expect(200)).body.data;
  };
  const login = async (): Promise<string> => (await http().post('/api/v1/auth/login').send({ email: 'demo@example.com', password: 'Demo@123456' }).expect(200)).body.data.accessToken;
  /** The mock pages of the fixtures do not exist: after these runs every article is enriched from its summary. */
  const decideContent = async (runs = 1) => {
    for (let i = 0; i < runs; i++) await job('news-content');
  };
  const titles = (l: { title: string }[]) => l.map((i) => i.title);
  const item = (n: number, over: object = {}) => ({ title: `Headline number ${n}`, link: `https://x.test/${n}`, description: `Text ${n}.`, publishedAt: new Date(Date.now() - n * HOUR).toISOString(), ...over });
  const only = async (...items: object[]) => {
    for (const source of ['decrypt', 'theblock']) await post('news/feed', { source, items: [] });
    await post('news/feed', { source: 'coindesk', items });
    await job('news-ingest');
    await decideContent();
  };
  const rows = () => prisma.newsArticle.findMany({ orderBy: { publishedAt: 'desc' }, include: { coins: true } });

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

  describe('ai-news-enrich', () => {
    it('20 articles per run in requests of five, each content once; a changed article alone is done again', async () => {
      await job('news-ingest');
      expect(await app.get(NewsEnrichService).hasWork()).toBe(false); // the full text comes first
      await decideContent(3);
      expect(await app.get(NewsEnrichService).hasWork()).toBe(true);
      expect(await enrich()).toEqual({ enriched: 20, failed: 0, requests: 4, stoppedBy: null });
      const done = (await rows()).map((r) => r.aiStatus);
      expect(done.slice(0, 20).every((s) => s === 'DONE')).toBe(true); // newest first
      expect(done.slice(20).every((s) => s === 'PENDING')).toBe(true);
      await enrich();
      expect(await enrich()).toMatchObject({ enriched: 8, requests: 2 });
      expect(await app.get(NewsEnrichService).hasWork()).toBe(false);
      expect(await enrich()).toMatchObject({ requests: 0 });
      expect((await calls()).counts['news-enrich']).toBe(10); // ⌈48 / 5⌉
      const a = (await prisma.newsArticle.findFirstOrThrow({ where: { title: FIREDANCER[0] }, include: { coins: true } }))!;
      expect(a).toMatchObject({ titleVi: `[vi] ${FIREDANCER[0]}`, sentiment: 'NEUTRAL', aiModel: 'mock', aiAttempts: 1, aiContentHash: a.contentHash, coins: [{ coingeckoId: 'solana' }] });

      await only(item(1), item(2));
      await enrich();
      await post('news/feed', { source: 'coindesk', items: [item(1), item(2, { description: 'Bitcoin text.' })] });
      await job('news-ingest');
      expect(await enrich()).toMatchObject({ enriched: 1, requests: 1 });
      const last = JSON.parse((await calls()).payloads.at(-1)!.input) as object[];
      expect(last).toEqual([{ id: expect.any(Number), title: 'Headline number 2', summary: 'Bitcoin text.' }]);
    });

    it('an unusable answer costs each article of the batch one attempt; then they are sent alone; three times = FAILED', async () => {
      await only(item(1), item(2));
      await post('ai/fail-next', { task: 'news-enrich', count: 2, mode: 'too-long' }); // news-ai-fixes: not JSON at all is now a cut-off batch
      expect(await enrich()).toEqual({ enriched: 0, failed: 2, requests: 1, stoppedBy: null });
      expect((await rows()).map((r) => [r.aiStatus, r.aiAttempts, r.aiLastError])).toEqual([['PENDING', 1, 'INVALID_RESPONSE:summaryVi.max'], ['PENDING', 1, 'INVALID_RESPONSE:summaryVi.max']]);
      expect(await enrich()).toMatchObject({ enriched: 1, failed: 1, requests: 2 }); // one request each
      await post('ai/fail-next', { task: 'news-enrich', count: 1, mode: 'invalid-json' }); // alone: the article's own attempt
      expect(await enrich()).toMatchObject({ failed: 1 });
      expect((await rows()).map((r) => [r.aiStatus, r.aiAttempts, r.aiLastError])).toEqual([['FAILED', 3, 'INVALID_JSON'], ['DONE', 2, null]]);
      expect(await enrich()).toMatchObject({ requests: 0 });
      const [failed] = (await list()).items;
      expect(failed).toMatchObject({ title: 'Headline number 1', titleVi: null, summaryVi: null, summaryEn: null, sentiment: null, coins: [], sourceSummary: 'Text 1.' });
    });

    it('Vietnamese without diacritics is not saved: it costs only that article an attempt (error code kept); three of them = FAILED (vi-diacritics §2)', async () => {
      await only(item(1, { title: 'Headline [[no-diacritics]] 1' }), item(2));
      expect(await enrich()).toEqual({ enriched: 1, failed: 1, requests: 1, stoppedBy: null }); // the other card of the batch is saved
      const bad = () => prisma.newsArticle.findFirstOrThrow({ where: { title: { contains: '[[no-diacritics]]' } } });
      expect(await bad()).toMatchObject({ aiStatus: 'PENDING', aiAttempts: 1, aiLastError: 'INVALID_RESPONSE:vi_no_diacritics', titleVi: null, summaryVi: null });
      expect((await prisma.newsArticle.findFirstOrThrow({ where: { title: 'Headline number 2' } })).aiStatus).toBe('DONE');
      // Texts from before the check (queued again by the one-time repair) stay visible until the last attempt fails (Phase 8 §6).
      const old = { titleVi: 'Nha phat trien Bitcoin co ke hoach du phong', summaryVi: 'Gia Bitcoin tang manh sau tin quy ETF', keyPointsVi: ['Gia Bitcoin tang manh'] };
      await prisma.newsArticle.updateMany({ where: { title: { contains: '[[no-diacritics]]' } }, data: old });
      await enrich();
      expect(await bad()).toMatchObject({ aiStatus: 'PENDING', aiAttempts: 2, ...old });
      expect(await enrich()).toMatchObject({ failed: 1 });
      expect(await bad()).toMatchObject({ aiStatus: 'FAILED', aiAttempts: 3, aiLastError: 'INVALID_RESPONSE:vi_no_diacritics', titleVi: null, summaryVi: null, keyPointsVi: [] });
      expect(await enrich()).toMatchObject({ requests: 0 });
    });

    it('a cut-off or non-JSON answer of a batch costs no attempt; its articles go in halved batches, alone it is an attempt (news-ai-fixes §2)', async () => {
      await only(...[1, 2, 3, 4, 5, 6, 7].map((n) => item(n)));
      const sizes = async (from: number) => (await calls()).payloads.slice(from).map((p) => (JSON.parse(p.input) as object[]).length);
      const byTitle = async (n: number) => (await prisma.newsArticle.findFirstOrThrow({ where: { title: `Headline number ${n}` } }))!;
      await post('ai/fail-next', { task: 'news-enrich', count: 1, mode: 'cut-off' });
      expect(await enrich()).toEqual({ enriched: 0, failed: 0, requests: 1, stoppedBy: 'CUT_OFF' }); // [1–5] cut off, [6, 7] not sent
      expect((await rows()).every((r) => r.aiStatus === 'PENDING' && r.aiAttempts === 0 && r.aiLastError === null)).toBe(true);
      await post('ai/fail-next', { task: 'news-enrich', count: 1, mode: 'invalid-json' });
      expect(await enrich()).toEqual({ enriched: 0, failed: 0, requests: 1, stoppedBy: 'INVALID_JSON' }); // [6, 7] first: still a batch of five
      expect((await rows()).every((r) => r.aiAttempts === 0)).toBe(true);
      expect(await enrich()).toEqual({ enriched: 7, failed: 0, requests: 5, stoppedBy: null });
      expect(await sizes(0)).toEqual([5, 2, 2, 2, 1, 1, 1]); // [1–5] → 2 + 2 + 1, [6, 7] → 1 + 1

      await only(item(8), item(9));
      await post('ai/fail-next', { task: 'news-enrich', count: 2, mode: 'cut-off' });
      expect(await enrich()).toEqual({ enriched: 0, failed: 0, requests: 1, stoppedBy: 'CUT_OFF' });
      expect(await enrich()).toEqual({ enriched: 1, failed: 1, requests: 2, stoppedBy: null }); // alone: the article's attempt, the run goes on
      expect([(await byTitle(8)).aiAttempts, (await byTitle(8)).aiLastError, (await byTitle(9)).aiStatus]).toEqual([1, 'CUT_OFF', 'DONE']);
      expect(await enrich()).toMatchObject({ enriched: 1 });
      expect(await byTitle(8)).toMatchObject({ aiStatus: 'DONE', aiAttempts: 2, aiLastError: null }); // cleared on success
    });

    it('an outage, a used-up budget or AI off end the run without using up an attempt', async () => {
      await only(...[1, 2, 3, 4, 5, 6, 7].map((n) => item(n)));
      await post('ai/fail-next', { task: 'news-enrich', count: 1, mode: 'rate-limit' });
      expect(await enrich()).toEqual({ enriched: 0, failed: 0, requests: 0, stoppedBy: 'HTTP_429' });
      expect((await rows()).every((r) => r.aiStatus === 'PENDING' && r.aiAttempts === 0)).toBe(true);
      await post('ai/budget', { key: 'llm:news-enrich', limit: 2 }); // the 429 was counted
      expect(await enrich()).toEqual({ enriched: 5, failed: 0, requests: 1, stoppedBy: 'BUDGET_EXHAUSTED' });
      expect((await http().get('/api/v1/health')).body.data.sources.llm.status).toBe('budget_exhausted');
      await post('ai/enabled', { enabled: false });
      expect(await enrich()).toMatchObject({ requests: 0, stoppedBy: null });
      expect(await app.get(NewsEnrichService).hasWork()).toBe(false);
    });

    it('unknown coins are dropped, HTML loses its brackets', async () => {
      await only(item(1, { description: 'Bitcoin and Solana rise.' }));
      await post('ai/fail-next', { task: 'news-enrich', count: 1, mode: 'unknown-coin' });
      await enrich();
      expect((await rows())[0].coins.map((c) => c.coingeckoId).sort()).toEqual(['bitcoin', 'solana']);
      await only(item(2));
      await post('ai/fail-next', { task: 'news-enrich', count: 1, mode: 'html' });
      await enrich();
      const html = (await prisma.newsArticle.findFirstOrThrow({ where: { title: 'Headline number 2' } }))!;
      expect(html.aiStatus).toBe('DONE');
      expect(`${html.titleVi} ${html.summaryVi} ${html.summaryEn}`).not.toMatch(/[<>]/);
      expect(html.summaryVi).toContain('script');
    });

    it('an article that changes while the request is running keeps nothing of the old answer', async () => {
      await only(item(1));
      const service = app.get(NewsEnrichService);
      const ai = (service as unknown as { ai: { generate: (...a: unknown[]) => Promise<unknown> } }).ai;
      const original = ai.generate.bind(ai);
      const spy = jest.spyOn(ai, 'generate').mockImplementation(async (...args) => {
        const answer = await original(...args);
        await prisma.newsArticle.updateMany({ data: { contentHash: sha256('changed meanwhile') } });
        return answer;
      });
      try {
        await service.run();
      } finally {
        spy.mockRestore();
      }
      expect((await rows())[0]).toMatchObject({ aiStatus: 'PENDING', titleVi: null, coins: [] });
    });
  });

  describe('ai-embed', () => {
    it('50 texts per run in requests of 25, each content once', async () => {
      await job('news-ingest');
      expect(await embed()).toEqual({ embedded: 48, stoppedBy: null });
      const { counts, payloads } = await calls();
      expect(counts.embed).toBe(48);
      expect(payloads).toHaveLength(2);
      expect(await embed()).toEqual({ embedded: 0, stoppedBy: null });
      expect(await app.get(NewsEmbedService).hasWork()).toBe(false);
      await only(item(1));
      await embed();
      await post('news/feed', { source: 'coindesk', items: [item(1, { description: 'Changed.' })] });
      await job('news-ingest');
      expect(await embed()).toEqual({ embedded: 1, stoppedBy: null });
      expect((await calls()).payloads.at(-1)!.input).toBe('Headline number 1\nChanged.');
    });

    it('a batch is cut to what is left of the budget; a failure ends the run and stores nothing', async () => {
      await job('news-ingest');
      await post('ai/budget', { key: 'llm:embed', limit: 30 });
      expect(await embed()).toEqual({ embedded: 30, stoppedBy: 'BUDGET_EXHAUSTED' });
      await post('ai/budget', { key: 'llm:embed', limit: 500 });
      await post('ai/fail-next', { task: 'embed', count: 1 });
      expect(await embed()).toEqual({ embedded: 0, stoppedBy: 'INVALID_RESPONSE' });
      expect(await embed()).toEqual({ embedded: 18, stoppedBy: null });
    });
  });

  describe('GET /news', () => {
    const prepare = async () => {
      await job('news-ingest');
      await decideContent(3);
      for (let i = 0; i < 3; i++) await enrich();
      await embed();
    };

    it('newest first in pages without a repeated item, also when a new article arrives in between', async () => {
      await prepare();
      const first = await list();
      expect(first).toMatchObject({ searchMode: 'none', nextCursor: expect.any(String) });
      expect(first.items).toHaveLength(20);
      expect(first.items[0]).toEqual({
        id: expect.any(Number),
        source: 'coindesk',
        sourceName: 'CoinDesk',
        url: 'https://www.coindesk.com/mock/bitcoin-climbs-above-its-weekly-range-as-spot-demand-returns',
        title: 'Bitcoin climbs above its weekly range as spot demand returns',
        titleVi: '[vi] Bitcoin climbs above its weekly range as spot demand returns',
        summaryVi: expect.stringMatching(/^\[vi\] Bitcoin gains/),
        summaryEn: expect.stringMatching(/^\[en\] Bitcoin gains/),
        sentiment: 'positive',
        coins: [{ symbol: 'BTCUSDT', name: 'Bitcoin' }],
        publishedAt: expect.stringMatching(/Z$/),
        sourceSummary: expect.stringMatching(/^Bitcoin gains/),
      });
      expect(first.items[1].coins).toEqual([]);
      const both = first.items.find((i) => i.title.startsWith('Bitcoin and Ethereum'))!;
      expect(both.coins.map((c) => c.symbol)).toEqual(['BTCUSDT', 'ETHUSDT']); // by rank
      await prisma.newsArticle.create({ data: { source: 'decrypt', url: 'https://x.test/new', title: 'New', titleNormHash: sha256('new'), sourceSummary: '', contentHash: sha256('new'), publishedAt: new Date(), fetchedAt: new Date() } });
      const second = await list({ cursor: first.nextCursor });
      const third = await list({ cursor: second.nextCursor });
      expect(third.nextCursor).toBeNull();
      const all = [...first.items, ...second.items, ...third.items];
      expect(new Set(all.map((i) => i.id)).size).toBe(48);
      expect(all.map((i) => i.publishedAt)).toEqual(all.map((i) => i.publishedAt).sort().reverse());
    });

    it('articles of the same second are paged by id', async () => {
      const publishedAt = new Date(Date.now() - HOUR).toISOString();
      await only(...[1, 2, 3, 4, 5].map((n) => item(n, { publishedAt })));
      const a = await list({ limit: 2 });
      const b = await list({ limit: 2, cursor: a.nextCursor });
      const c = await list({ limit: 2, cursor: b.nextCursor });
      expect(titles([...a.items, ...b.items, ...c.items])).toEqual([5, 4, 3, 2, 1].map((n) => `Headline number ${n}`));
      expect(c.nextCursor).toBeNull();
    });

    it('filters by coin, sentiment and source', async () => {
      await prepare();
      const btc = await list({ coin: 'btcusdt', limit: 50 });
      expect(btc.items.length).toBeGreaterThan(20);
      expect(btc.items.every((i) => i.coins.some((c) => c.symbol === 'BTCUSDT'))).toBe(true);
      const bad = await list({ sentiment: 'negative', source: 'decrypt' });
      expect(bad.items.length).toBeGreaterThan(0);
      expect(bad.items.every((i) => i.sentiment === 'negative' && i.source === 'decrypt')).toBe(true);
      expect((await list({ coin: 'ADAUSDT', sentiment: 'negative' })).items).toEqual([]);
      await prisma.coinCatalog.update({ where: { coingeckoId: 'cardano' }, data: { binanceSymbol: null } });
      expect(await list({ coin: 'ADAUSDT' })).toEqual({ items: [], nextCursor: null, searchMode: 'none' });
    });

    it('refuses bad parameters', async () => {
      const code = async (query: object, status: number) => (await http().get('/api/v1/news').query(query).expect(status)).body.error;
      expect((await code({ coin: 'FAKEUSDT' }, 404)).code).toBe('SYMBOL_NOT_FOUND');
      for (const [query, field, c] of [
        [{ coin: 'BTC-USDT' }, 'coin', 'INVALID_SYMBOL_FORMAT'],
        [{ sentiment: 'bullish' }, 'sentiment', 'INVALID_ENUM'],
        [{ source: 'nope' }, 'source', 'INVALID_ENUM'],
        [{ q: ' a ' }, 'q', 'TOO_SHORT'],
        [{ q: 'a'.repeat(201) }, 'q', 'TOO_LONG'],
        [{ limit: 51 }, 'limit', 'OUT_OF_RANGE'],
        [{ cursor: 'zzz' }, 'cursor', 'INVALID_TYPE'],
        [{ cursor: Buffer.from('r.20').toString('base64url') }, 'cursor', 'INVALID_TYPE'],
      ] as const) {
        expect(await code(query, 400)).toEqual({ code: 'VALIDATION_ERROR', details: [expect.objectContaining({ field, code: c })] });
      }
      expect((await http().get('/api/v1/news').set('Authorization', 'Bearer nope').expect(401)).body.error.code).toBe('UNAUTHENTICATED');
      expect((await http().get('/api/v1/news/sources').expect(200)).body.data).toEqual([{ id: 'coindesk', name: 'CoinDesk' }, { id: 'decrypt', name: 'Decrypt' }, { id: 'theblock', name: 'The Block' }]);
    });

    it('guest search: every word, any case, in any shown text, wildcards are literal; no provider call', async () => {
      await prepare();
      const before = await calls();
      const r = await list({ q: ' FIREDANCER  solana ' });
      expect(r.searchMode).toBe('keyword');
      expect(titles(r.items).sort()).toEqual(FIREDANCER.slice(0, 4).sort());
      expect(r.items.map((i) => i.publishedAt)).toEqual(r.items.map((i) => i.publishedAt).sort().reverse());
      expect((await list({ q: '[vi] firedancer' })).items).toHaveLength(4); // the AI texts
      for (const q of ['%%', '__', 'fire%cer', '\\\\']) expect((await list({ q })).items).toEqual([]);
      expect((await list({ q: 'firedancer', source: 'theblock' })).items).toHaveLength(1);
      const page = await list({ q: 'bitcoin', limit: 5 });
      const next = await list({ q: 'bitcoin', limit: 5, cursor: page.nextCursor });
      expect(new Set([...page.items, ...next.items].map((i) => i.id)).size).toBe(10);
      expect(await calls()).toEqual(before);
    });

    it('logged-in search: by similarity, the query embedded once and cached without the text', async () => {
      await prepare();
      const token = await login();
      const before = (await calls()).counts.embed;
      const r = await list({ q: `  ${QUERY.toUpperCase()} ` }, token);
      expect(r.searchMode).toBe('semantic');
      expect(titles(r.items).slice(0, 5)).toEqual(FIREDANCER);
      expect((await calls()).payloads.at(-1)).toEqual({ task: 'embed', input: QUERY });
      await list({ q: QUERY }, token);
      expect((await calls()).counts.embed).toBe(before + 1);
      const cached = await prisma.aiQueryCache.findMany();
      expect(cached.map((c) => c.queryHash)).toEqual([sha256(QUERY)]);

      const second = await list({ q: QUERY, cursor: r.nextCursor }, token);
      const third = await list({ q: QUERY, cursor: second.nextCursor }, token);
      expect(new Set([...r.items, ...second.items, ...third.items].map((i) => i.id)).size).toBe(48);
      expect(third).toMatchObject({ searchMode: 'semantic', nextCursor: null });
      const filtered = await list({ q: QUERY, source: 'theblock', coin: 'SOLUSDT' }, token);
      expect(titles(filtered.items)).toEqual([FIREDANCER[3], FIREDANCER[4]]);

      await Promise.all([1, 2, 3].map(() => app.get(QueryEmbeddingService).embed('three at the same time')));
      expect((await calls()).counts.embed).toBe(before + 2);
    });

    it('falls back to keywords: AI off, budget used up, provider error; a list keeps its mode', async () => {
      await prepare();
      const token = await login();
      const semantic = await list({ q: QUERY, limit: 2 }, token);
      const keyword = await list({ q: 'bitcoin', limit: 2 });
      expect(await list({ q: 'bitcoin', limit: 2, cursor: keyword.nextCursor }, token)).toMatchObject({ searchMode: 'keyword' });
      await post('ai/fail-next', { task: 'embed', count: 1, mode: 'error' });
      expect((await list({ q: 'firedancer' }, token)).searchMode).toBe('keyword');
      expect((await list({ q: 'firedancer' }, token)).searchMode).toBe('semantic');
      await post('ai/budget', { key: 'llm:search', limit: 1 });
      expect((await list({ q: 'another text' }, token)).searchMode).toBe('keyword');
      expect((await list({ q: QUERY }, token)).searchMode).toBe('semantic'); // cached
      await post('ai/enabled', { enabled: false });
      expect(await list({ q: QUERY }, token)).toMatchObject({ searchMode: 'keyword' });
      expect(await list({ q: QUERY, cursor: semantic.nextCursor }, token)).toEqual({ items: [], nextCursor: null, searchMode: 'keyword' });
    });

    it('assistant search_news (7f): the same similarity search, only the last days, texts in the asked language; keywords as fallback', async () => {
      await prepare();
      const news = app.get(NewsService);
      const search = (over: Partial<Parameters<NewsService['searchForAssistant']>[0]> = {}) => news.searchForAssistant({ query: QUERY, days: 7, locale: 'vi', limit: 5, ...over });
      const vi = await search();
      expect(vi.map((a) => a.title)).toEqual(FIREDANCER.map((t) => `[vi] ${t}`));
      expect(vi[0]).toEqual({ id: expect.any(Number), title: `[vi] ${FIREDANCER[0]}`, source: expect.any(String), publishedAt: expect.stringMatching(/Z$/), summary: expect.stringMatching(/^\[vi\] /), keyPoints: expect.any(Array) });
      const en = await search({ locale: 'en' });
      expect(en.map((a) => a.title)).toEqual(FIREDANCER);
      expect(en[0].summary).toMatch(/^\[en\] /);

      await prisma.newsArticle.update({ where: { id: vi[0].id }, data: { publishedAt: new Date(Date.now() - 10 * 24 * HOUR) } });
      expect((await search()).map((a) => a.id)).not.toContain(vi[0].id);
      expect((await search({ days: 30 }))[0].id).toBe(vi[0].id);

      const solana = new Set((await prisma.newsArticleCoin.findMany({ where: { coingeckoId: 'solana' } })).map((c) => c.articleId));
      const sol = await search({ symbol: 'SOLUSDT' });
      expect(sol.length).toBeGreaterThan(0);
      expect(sol.every((a) => solana.has(a.id))).toBe(true);
      expect(await search({ symbol: 'FAKEUSDT' })).toEqual([]); // no catalog coin: nothing can be tagged with it

      await post('ai/enabled', { enabled: false });
      const keyword = await search({ query: 'Firedancer, client?', locale: 'en' });
      expect(keyword.length).toBeGreaterThan(0);
      expect(keyword.every((a) => /firedancer/i.test(a.title) || /firedancer/i.test(a.summary))).toBe(true);
      expect(keyword.map((a) => a.publishedAt)).toEqual(keyword.map((a) => a.publishedAt).sort().reverse());
      expect((await search({ query: 'zzzz qqqq', symbol: 'SOLUSDT' })).length).toBeGreaterThan(0); // no word matches: newest news of the coin
      expect(await search({ query: 'zzzz qqqq' })).toEqual([]);
    });

    it('20 searches per minute and user; guests and plain lists are not counted', async () => {
      const token = await login();
      for (let i = 0; i < 20; i++) await list({ q: 'same text' }, token);
      const res = await http().get('/api/v1/news').query({ q: 'same text' }).set('Authorization', `Bearer ${token}`).expect(429);
      expect(res.body.error.code).toBe('RATE_LIMITED');
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
      await list({}, token);
      for (let i = 0; i < 21; i++) await list({ q: 'same text' });
      await post('reset');
      await list({ q: 'same text' }, await login());
    });
  });

  describe('GET /news/:id', () => {
    it('the article with its nearest neighbours, without itself and copies; nothing without an embedding', async () => {
      await job('news-ingest');
      const { id, titleNormHash, contentHash } = await prisma.newsArticle.findFirstOrThrow({ where: { title: FIREDANCER[0] } });
      const get = async (): Promise<NewsArticleView> => (await http().get(`/api/v1/news/${id}`).expect(200)).body.data;
      expect((await get()).related).toEqual([]);
      const copy = await prisma.newsArticle.create({ data: { source: 'decrypt', url: 'https://x.test/copy', title: FIREDANCER[0], titleNormHash, sourceSummary: 'The Firedancer validator client again.', contentHash: sha256('copy'), publishedAt: new Date(Date.now() - 72 * HOUR), fetchedAt: new Date() } });
      expect(await embed()).toMatchObject({ embedded: 49 });
      const before = await calls();
      const a = await get();
      expect(titles(a.related)).toEqual([...FIREDANCER.slice(1), 'BNB Chain halves its block time again']);
      expect(a.related.some((r) => r.id === id || r.id === copy.id)).toBe(false);
      expect(a).toMatchObject({ id, title: FIREDANCER[0], sourceSummary: expect.stringContaining('Firedancer validator client now produces') });
      expect(a.related[0]).not.toHaveProperty('sourceSummary');
      expect(a).not.toHaveProperty('titleNormHash');
      expect(contentHash).toHaveLength(64);
      expect(await calls()).toEqual(before);
    });

    it('unknown → NEWS_NOT_FOUND; not a number → VALIDATION_ERROR', async () => {
      expect((await http().get('/api/v1/news/999999').expect(404)).body.error.code).toBe('NEWS_NOT_FOUND');
      expect((await http().get('/api/v1/news/abc').expect(400)).body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  it('news-retention also deletes cached search texts older than 30 days', async () => {
    const queries = app.get(QueryEmbeddingService);
    await queries.embed('old text');
    await queries.embed('young text');
    await prisma.aiQueryCache.update({ where: { queryHash: sha256('old text') }, data: { createdAt: new Date(Date.now() - 31 * 24 * HOUR) } });
    await job('news-retention');
    expect((await prisma.aiQueryCache.findMany()).map((c) => c.queryHash)).toEqual([sha256('young text')]);
  });
});
