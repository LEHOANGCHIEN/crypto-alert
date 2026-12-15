import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SCREENER_PARSES_PER_HOUR, ScreenerParseService, screenerQueryHash } from '../../src/modules/screener/screener-parse.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createTestApp } from '../helpers/app';
import { addUser, type TestUser } from '../helpers/community';

describe('POST /screener/parse (real test DB, mock LLM)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let alice: TestUser;
  const http = () => request(app.getHttpServer());
  const post = (path: string, body: object = {}) => http().post(`/api/v1/test/${path}`).send(body).expect(201);
  const parse = (text: string, user: TestUser | null = alice) => {
    const req = http().post('/api/v1/screener/parse').send({ text, locale: 'vi' });
    return user ? req.set(user.auth) : req;
  };
  const calls = async () => (await http().get('/api/v1/test/ai/calls').expect(200)).body.data as { counts: Record<string, number>; payloads: { task: string; input: string }[] };

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await post('reset');
    alice = await addUser(app, 'Alice');
  });
  afterAll(async () => {
    await app.close();
  });

  it('logged-in only; the table stays public', async () => {
    expect((await parse('vốn hoá trên 10 tỷ', null).expect(401)).body.error.code).toBe('UNAUTHENTICATED');
    await http().get('/api/v1/screener').expect(200);
  });

  it('converts a description once; the same text again is served from the cache without a call', async () => {
    const first = (await parse('vốn hoá trên 10 tỷ, rsi dưới 30').expect(200)).body.data;
    expect(first).toEqual({ filters: { cap: 'gt10b', rsi: 'lt30' }, sort: 'marketCap', dir: 'desc', unmatched: [], cached: false });
    const { counts, payloads } = await calls();
    expect(counts['screener-nl']).toBe(1);
    expect(payloads.filter((p) => p.task === 'screener-nl').map((p) => p.input)).toEqual(['{"text":"vốn hoá trên 10 tỷ, rsi dưới 30"}']);
    const again = (await parse('  VỐN HOÁ trên   10 tỷ, rsi dưới 30 ').expect(200)).body.data;
    expect(again).toEqual({ ...first, cached: true });
    expect((await calls()).counts['screener-nl']).toBe(1);
    const row = await prisma.screenerNlCache.findUniqueOrThrow({ where: { queryHash: screenerQueryHash('vốn hoá trên 10 tỷ, rsi dưới 30') } });
    expect(row).toMatchObject({ model: 'mock', result: { filters: { cap: 'gt10b', rsi: 'lt30' }, sort: 'marketCap', dir: 'desc', unmatched: [] } });
    expect(JSON.stringify(row)).not.toContain('vốn hoá');
  });

  it('lists what it cannot express in the user’s own words', async () => {
    expect((await parse('tăng 24h trên 5, có đội ngũ mạnh').expect(200)).body.data).toEqual({ filters: { ch24: 'gt5' }, sort: 'marketCap', dir: 'desc', unmatched: ['có đội ngũ mạnh'], cached: false });
  });

  it('20 provider requests per user and hour; cache hits are not counted', async () => {
    for (let i = 0; i < SCREENER_PARSES_PER_HOUR; i++) await parse(`rsi dưới 30, mô tả ${i}`).expect(200);
    for (let i = 0; i < 3; i++) expect((await parse('rsi dưới 30, mô tả 0').expect(200)).body.data.cached).toBe(true);
    const res = await parse('rsi dưới 30, mô tả mới').expect(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    expect((await calls()).counts['screener-nl']).toBe(SCREENER_PARSES_PER_HOUR);
    await parse('rsi dưới 30, mô tả mới', await addUser(app, 'Bob')).expect(200);
  });

  it('AI off or budget 0 → ASSISTANT_OFF; outage or unusable answer → AI_UNAVAILABLE; used up → AI_BUDGET_EXHAUSTED; nothing cached', async () => {
    await post('ai/enabled', { enabled: false });
    expect((await parse('rsi dưới 30').expect(503)).body.error.code).toBe('ASSISTANT_OFF');
    await post('ai/enabled', { enabled: true });
    await post('ai/budget', { key: 'llm:screener-nl', limit: 0 });
    expect((await parse('rsi dưới 30').expect(503)).body.error.code).toBe('ASSISTANT_OFF');
    await post('ai/budget', { key: 'llm:screener-nl', limit: 40 });
    await post('ai/fail-next', { task: 'screener-nl', count: 1, mode: 'rate-limit' });
    expect((await parse('rsi dưới 30').expect(503)).body.error.code).toBe('AI_UNAVAILABLE');
    await post('ai/fail-next', { task: 'screener-nl', count: 1, mode: 'invalid-json' });
    expect((await parse('rsi dưới 30').expect(503)).body.error.code).toBe('AI_UNAVAILABLE');
    await post('ai/budget', { key: 'llm:screener-nl', limit: 2 }); // both failed requests stay counted
    expect((await parse('rsi dưới 30').expect(503)).body.error.code).toBe('AI_BUDGET_EXHAUSTED');
    expect(await prisma.screenerNlCache.count()).toBe(0);
  });

  it('validates the text: 3–300 characters on one line', async () => {
    for (const [text, code] of [['ab', 'TOO_SHORT'], ['x'.repeat(301), 'TOO_LONG']] as const) {
      expect((await parse(text).expect(400)).body.error.details).toEqual([expect.objectContaining({ field: 'text', code })]);
    }
    expect((await http().post('/api/v1/screener/parse').set(alice.auth).send({ text: 'rsi dưới 30', locale: 'de' }).expect(400)).body.error.details[0]).toMatchObject({ field: 'locale', code: 'INVALID_ENUM' });
    expect((await calls()).counts['screener-nl']).toBe(0);
  });

  it('the retention job deletes descriptions unused for 30 days', async () => {
    await parse('rsi dưới 30').expect(200);
    await parse('rsi trên 70').expect(200);
    await prisma.screenerNlCache.updateMany({ where: { queryHash: screenerQueryHash('rsi trên 70') }, data: { lastUsedAt: new Date(Date.now() - 31 * 86_400_000) } });
    await post('jobs/run', { job: 'news-retention' });
    expect((await prisma.screenerNlCache.findMany()).map((r) => r.queryHash)).toEqual([screenerQueryHash('rsi dưới 30')]);
    expect(await app.get(ScreenerParseService).deleteExpired(new Date(Date.now() + 31 * 86_400_000))).toBe(1);
  });
});
