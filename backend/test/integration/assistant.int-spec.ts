import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { NewsEmbedService } from '../../src/modules/news/news-embed.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createTestApp } from '../helpers/app';
import { addUser, type TestUser } from '../helpers/community';

type Calls = { counts: Record<string, number>; payloads: { task: string; input: string }[] };

describe('assistant (real test DB, mock LLM)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let alice: TestUser;
  let bob: TestUser;
  const http = () => request(app.getHttpServer());
  const post = (path: string, body: object = {}) => http().post(`/api/v1/test/${path}`).send(body).expect(201);
  const calls = async (): Promise<Calls> => (await http().get('/api/v1/test/ai/calls').expect(200)).body.data;
  const asked = async () => (await calls()).counts.assistant;
  const send = (user: TestUser, text: string, over: object = {}) => http().post('/api/v1/assistant/messages').set(user.auth).send({ text, locale: 'vi', ...over });
  const status = async (user: TestUser) => (await http().get('/api/v1/assistant/status').set(user.auth).expect(200)).body.data as { enabled: boolean; remainingToday: number };
  const rows = async () => ({ conversations: await prisma.assistantConversation.count(), messages: await prisma.assistantMessage.count() });
  /** Waits (without sleeping) until the mock has received `n` assistant requests. */
  const untilAsked = async (n: number) => {
    while ((await asked()) < n) await new Promise((r) => setImmediate(r));
  };

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await post('reset');
    alice = await addUser(app, 'Alice');
    bob = await addUser(app, 'Bob');
  });
  afterAll(async () => {
    await app.close();
  });

  it('every route needs a logged-in user', async () => {
    for (const [method, path] of [['get', 'status'], ['get', 'conversations'], ['get', 'conversations/1'], ['delete', 'conversations/1'], ['post', 'messages']] as const) {
      expect((await http()[method](`/api/v1/assistant/${path}`).expect(401)).body.error.code).toBe('UNAUTHENTICATED');
    }
  });

  it('answers with a tool, stores both messages and the conversation, and counts the day', async () => {
    await post('market/tick', { symbol: 'BTCUSDT', price: 61234.5 });
    expect(await status(alice)).toEqual({ enabled: true, remainingToday: 30 });
    const res = await send(alice, '  Giá BTC hiện tại thế nào?  ', { context: { symbol: 'BTCUSDT' } }).expect(201);
    const { conversation, userMessage, assistantMessage } = res.body.data;
    expect(conversation).toEqual({ id: expect.any(Number), title: 'Giá BTC hiện tại thế nào?', updatedAt: expect.any(String) });
    expect(userMessage).toEqual({ id: expect.any(Number), role: 'user', text: 'Giá BTC hiện tại thế nào?', toolCalls: [], citations: [], action: null, dataAt: null, createdAt: expect.any(String) });
    expect(assistantMessage).toMatchObject({ role: 'assistant', toolCalls: [{ name: 'get_market_snapshot', args: { symbols: ['BTCUSDT'] }, ok: true, code: null }], citations: [], action: null, dataAt: expect.any(String) });
    expect(assistantMessage.text).toContain('**61.234,5**');
    expect(assistantMessage.id).toBe(userMessage.id + 1);
    expect(await asked()).toBe(2);
    expect(await status(alice)).toEqual({ enabled: true, remainingToday: 29 });
    const stored = await prisma.assistantMessage.findUniqueOrThrow({ where: { id: assistantMessage.id } });
    expect(stored).toMatchObject({ requests: 2, model: 'mock', tokensIn: 200, tokensOut: 40 });

    // The payload: system prompt with the viewed pair, the declarations, the question; nothing about the user.
    const payloads = (await calls()).payloads.filter((p) => p.task === 'assistant').map((p) => p.input);
    const first = JSON.parse(payloads[0]) as { system: string; contents: unknown[]; tools: { name: string }[] };
    expect(first.system).toContain('The user is viewing BTCUSDT.');
    expect(first.system).toContain('Answer in Vietnamese.');
    expect(first.tools.map((t) => t.name)).toEqual(['get_market_snapshot', 'get_technicals', 'get_price_history', 'get_derivatives', 'get_market_overview', 'search_news', 'screen_coins', 'draft_alert', 'decline']);
    expect(first.contents).toEqual([{ role: 'user', parts: [{ text: 'Giá BTC hiện tại thế nào?' }] }]);
    for (const p of payloads) {
      for (const secret of ['alice@example.com', '"alice"', 'Alice', `"userId"`, `"id":${alice.id},`]) expect(p).not.toContain(secret);
    }
  });

  it('a follow-up sends the last messages as plain text and moves the conversation to the top', async () => {
    const one = (await send(alice, 'Xin chào').expect(201)).body.data.conversation.id as number;
    const two = (await send(alice, 'Giá ETH?').expect(201)).body.data.conversation.id as number;
    let list = (await http().get('/api/v1/assistant/conversations').set(alice.auth).expect(200)).body.data;
    expect(list.items.map((c: { id: number }) => c.id)).toEqual([two, one]);
    await send(alice, 'Còn BTC thì sao?', { conversationId: one }).expect(201);
    list = (await http().get('/api/v1/assistant/conversations').set(alice.auth).expect(200)).body.data;
    expect(list).toEqual({ items: [expect.objectContaining({ id: one, title: 'Xin chào' }), expect.objectContaining({ id: two })], nextCursor: null });
    const last = JSON.parse((await calls()).payloads.filter((p) => p.task === 'assistant').at(-2)!.input) as { contents: { role: string; parts: { text?: string }[] }[]; system: string };
    expect(last.contents.map((c) => c.role)).toEqual(['user', 'model', 'user']);
    expect(last.contents[0].parts).toEqual([{ text: 'Xin chào' }]);
    expect(last.contents[2].parts).toEqual([{ text: 'Còn BTC thì sao?' }]);
    expect(last.system).not.toContain('viewing');

    const conv = (await http().get(`/api/v1/assistant/conversations/${one}`).set(alice.auth).expect(200)).body.data;
    expect(conv.messages.map((m: { role: string }) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant']);

    const page1 = (await http().get('/api/v1/assistant/conversations?limit=1').set(alice.auth).expect(200)).body.data;
    expect(page1.items.map((c: { id: number }) => c.id)).toEqual([one]);
    const page2 = (await http().get(`/api/v1/assistant/conversations?limit=1&cursor=${page1.nextCursor}`).set(alice.auth).expect(200)).body.data;
    expect(page2).toEqual({ items: [expect.objectContaining({ id: two })], nextCursor: null });
  });

  it('another user’s conversation does not exist for get, delete and follow-ups', async () => {
    const id = (await send(alice, 'Xin chào').expect(201)).body.data.conversation.id as number;
    for (const req of [http().get(`/api/v1/assistant/conversations/${id}`).set(bob.auth), http().delete(`/api/v1/assistant/conversations/${id}`).set(bob.auth), send(bob, 'Giá BTC?', { conversationId: id })]) {
      expect((await req.expect(404)).body.error.code).toBe('CONVERSATION_NOT_FOUND');
    }
    expect(await asked()).toBe(1);
    expect((await http().delete(`/api/v1/assistant/conversations/${id}`).set(alice.auth).expect(200)).body.data).toEqual({ id });
    expect(await rows()).toEqual({ conversations: 0, messages: 0 });
    expect((await http().get(`/api/v1/assistant/conversations/${id}`).set(alice.auth).expect(404)).body.error.code).toBe('CONVERSATION_NOT_FOUND');
  });

  it('stores nothing when the answer fails: outage, unusable answer, budget used up on round 2, endless tools', async () => {
    await post('ai/fail-next', { task: 'assistant', count: 1, mode: 'rate-limit' });
    expect((await send(alice, 'Giá BTC?').expect(503)).body.error.code).toBe('AI_UNAVAILABLE');
    await post('ai/fail-next', { task: 'assistant', count: 1, mode: 'invalid-json' });
    expect((await send(alice, 'Giá BTC?').expect(503)).body.error.code).toBe('AI_UNAVAILABLE');
    const before = await asked(); // the two failed requests stay counted: one unit is left for round 1
    await post('ai/budget', { key: 'llm:assistant', limit: before + 1 });
    expect((await send(alice, 'Giá BTC?').expect(503)).body.error.code).toBe('AI_BUDGET_EXHAUSTED');
    expect((await asked()) - before).toBe(1);
    await post('ai/budget', { key: 'llm:assistant', limit: 120 });
    const loopStart = await asked();
    expect((await send(alice, 'Giá BTC? [[loop]]').expect(503)).body.error.code).toBe('AI_UNAVAILABLE');
    expect((await asked()) - loopStart).toBe(4);
    expect(await rows()).toEqual({ conversations: 0, messages: 0 });
    expect((await status(alice)).remainingToday).toBe(30);
  });

  it('AI off or budget 0 → ASSISTANT_OFF before any call; status says so', async () => {
    await post('ai/enabled', { enabled: false });
    expect(await status(alice)).toEqual({ enabled: false, remainingToday: 30 });
    expect((await send(alice, 'Giá BTC?').expect(503)).body.error.code).toBe('ASSISTANT_OFF');
    await post('ai/enabled', { enabled: true });
    await post('ai/budget', { key: 'llm:assistant', limit: 0 });
    expect((await status(alice)).enabled).toBe(false);
    expect((await send(alice, 'Giá BTC?').expect(503)).body.error.code).toBe('ASSISTANT_OFF');
    expect(await asked()).toBe(0);
    expect(await rows()).toEqual({ conversations: 0, messages: 0 });
  });

  it('one message in progress per user: a second one is ASSISTANT_BUSY, another user is not blocked', async () => {
    await post('ai/hold', { hold: true });
    const first = send(alice, 'Giá BTC?').then((r) => r);
    await untilAsked(1);
    expect((await send(alice, 'Giá ETH?').expect(409)).body.error.code).toBe('ASSISTANT_BUSY');
    const other = send(bob, 'Giá ETH?').then((r) => r); // waits in the queue behind alice's held request, not refused
    await post('ai/hold', { hold: false });
    expect((await first).status).toBe(201);
    expect((await other).status).toBe(201);
    expect((await send(alice, 'Giá ETH?').expect(201)).body.data.conversation.title).toBe('Giá ETH?');
  });

  it('a conversation deleted while its answer was made: CONVERSATION_NOT_FOUND, nothing stored', async () => {
    const id = (await send(alice, 'Xin chào').expect(201)).body.data.conversation.id as number;
    await post('ai/hold', { hold: true });
    const pending = send(alice, 'Giá BTC?', { conversationId: id }).then((r) => r);
    await untilAsked(2);
    await http().delete(`/api/v1/assistant/conversations/${id}`).set(alice.auth).expect(200);
    await post('ai/hold', { hold: false });
    const res = await pending;
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('CONVERSATION_NOT_FOUND');
    expect(await rows()).toEqual({ conversations: 0, messages: 0 });
  });

  it('30 stored messages per UTC day: the 31st is RATE_LIMITED until midnight; earlier days do not count', async () => {
    const now = new Date();
    const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - 1000);
    await prisma.assistantConversation.create({
      data: {
        userId: alice.id,
        title: 'seeded',
        messages: { create: [...Array.from({ length: 30 }, () => ({ role: 'USER' as const, text: 'q' })), { role: 'USER' as const, text: 'old', createdAt: yesterday }] },
      },
    });
    expect(await status(alice)).toEqual({ enabled: true, remainingToday: 0 });
    const res = await send(alice, 'Giá BTC?').expect(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
    const expected = Math.ceil((Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) - Date.now()) / 1000);
    expect(Math.abs(Number(res.headers['retry-after']) - expected)).toBeLessThanOrEqual(2);
    expect(await asked()).toBe(0);
    expect((await status(bob)).remainingToday).toBe(30);
  });

  it('6 messages per minute per user', async () => {
    for (let i = 0; i < 6; i++) await send(alice, 'Xin chào').expect(201);
    const res = await send(alice, 'Xin chào').expect(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    await send(bob, 'Xin chào').expect(201);
  });

  it('at most 50 conversations: a new one deletes the least recently updated', async () => {
    const base = Date.now() - 86_400_000;
    await prisma.assistantConversation.createMany({ data: Array.from({ length: 50 }, (_, i) => ({ userId: alice.id, title: `c${i}`, updatedAt: new Date(base + i * 1000) })) });
    await prisma.assistantConversation.create({ data: { userId: bob.id, title: 'bob', updatedAt: new Date(base - 5000) } });
    await send(alice, 'Xin chào').expect(201);
    const titles = (await prisma.assistantConversation.findMany({ where: { userId: alice.id }, select: { title: true } })).map((c) => c.title);
    expect(titles).toHaveLength(50);
    expect(titles).not.toContain('c0');
    expect(titles).toContain('c1');
    expect(titles).toContain('Xin chào');
    expect(await prisma.assistantConversation.count({ where: { userId: bob.id } })).toBe(1);
  });

  it('cites only articles that search_news returned; a deleted article becomes a null citation', async () => {
    for (const source of ['decrypt', 'theblock']) await post('news/feed', { source, items: [] });
    await post('news/feed', { source: 'coindesk', items: [{ title: 'Stablecoin supply reaches a record', link: 'https://x.test/1', description: 'Supply grew.', publishedAt: new Date(Date.now() - 3_600_000).toISOString() }] });
    await post('jobs/run', { job: 'news-ingest' });
    await app.get(NewsEmbedService).run();
    const article = await prisma.newsArticle.findFirstOrThrow();
    const res = await send(alice, 'Tóm tắt tin tức hôm nay [[bad-citation]] [[html]]').expect(201);
    const answer = res.body.data.assistantMessage;
    expect(answer.toolCalls).toEqual([{ name: 'search_news', args: { query: 'Tóm tắt tin tức hôm nay [[bad-citation]] [[html]]', days: 7 }, ok: true, code: null }]);
    expect(answer.text).toContain('[1]');
    expect(answer.text).not.toContain('999999');
    expect(answer.text).not.toMatch(/[<>]/);
    expect(answer.text).toContain('img src=x onerror=alert(1)');
    expect(answer.citations).toEqual([{ n: 1, news: expect.objectContaining({ id: article.id, title: 'Stablecoin supply reaches a record', sourceName: 'CoinDesk' }) }]);
    await prisma.newsArticle.delete({ where: { id: article.id } });
    const conv = (await http().get(`/api/v1/assistant/conversations/${res.body.data.conversation.id}`).set(alice.auth).expect(200)).body.data;
    expect(conv.messages[1].citations).toEqual([{ n: 1, news: null }]);
  });

  it('validates the body before anything else', async () => {
    const cases: [object, string, string][] = [
      [{ text: '   ', locale: 'vi' }, 'text', 'REQUIRED'],
      [{ text: 'x'.repeat(1001), locale: 'vi' }, 'text', 'TOO_LONG'],
      [{ text: 'hi', locale: 'fr' }, 'locale', 'INVALID_ENUM'],
      [{ text: 'hi', locale: 'vi', conversationId: 0 }, 'conversationId', 'OUT_OF_RANGE'],
      [{ text: 'hi', locale: 'vi', extra: 1 }, 'extra', 'UNKNOWN_FIELD'],
      [{ text: 'hi', locale: 'vi', context: { symbol: 'btc-usdt' } }, 'context.symbol', 'INVALID_SYMBOL_FORMAT'],
      [{ text: 'hi', locale: 'vi', context: { other: 1 } }, 'context.other', 'UNKNOWN_FIELD'],
    ];
    for (const [body, field, code] of cases) {
      const res = await http().post('/api/v1/assistant/messages').set(alice.auth).send(body).expect(400);
      expect(res.body.error).toEqual({ code: 'VALIDATION_ERROR', details: [expect.objectContaining({ field, code })] });
    }
    expect((await http().get('/api/v1/assistant/conversations?limit=51').set(alice.auth).expect(400)).body.error.code).toBe('VALIDATION_ERROR');
    expect(await asked()).toBe(0);
  });

  it('an unknown viewed pair is not sent; an English question gets an English answer', async () => {
    await post('market/tick', { symbol: 'BTCUSDT', price: 61234.5 });
    const res = await send(alice, 'What is the BTC price?', { locale: 'en', context: { symbol: 'NOPEUSDT' } }).expect(201);
    expect(res.body.data.assistantMessage.text).toContain('**61,234.5**');
    const sent = JSON.parse((await calls()).payloads.find((p) => p.task === 'assistant')!.input) as { system: string };
    expect(sent.system).toContain('Answer in English.');
    expect(sent.system).not.toContain('viewing');
  });
});
