import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AiService } from '../../src/modules/ai/ai.service';
import { PrismaCallCounterStore } from '../../src/modules/sources/call-counter.store';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createTestApp } from '../helpers/app';

describe('AI base (real test DB, mock LLM)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await http().post('/api/v1/test/reset').expect(201);
  });
  afterAll(async () => {
    await app.close();
  });

  it('the migration installed pgvector and the cosine HNSW index', async () => {
    const ext = await prisma.$queryRaw<{ extname: string }[]>`SELECT extname FROM pg_extension WHERE extname = 'vector'`;
    expect(ext).toHaveLength(1);
    const idx = await prisma.$queryRaw<{ indexdef: string }[]>`SELECT indexdef FROM pg_indexes WHERE indexname = 'news_articles_embedding_hnsw_idx'`;
    expect(idx).toHaveLength(1);
    expect(idx[0].indexdef).toMatch(/USING hnsw \(embedding vector_cosine_ops\)/);
  });

  it('counters take several units at once, all or nothing, also under a race', async () => {
    const store = app.get(PrismaCallCounterStore);
    expect(await store.tryIncrement('llm:embed', '2026-12-03', 10, 8)).toBe(true);
    expect(await store.tryIncrement('llm:embed', '2026-12-03', 10, 3)).toBe(false);
    expect(await store.get('llm:embed', '2026-12-03')).toBe(8);
    expect(await store.tryIncrement('llm:embed', '2026-12-03', 10, 2)).toBe(true);
    expect(await store.tryIncrement('llm:embed', '2026-12-04', 10, 11)).toBe(false); // a first batch larger than the budget
    const results = await Promise.all(Array.from({ length: 10 }, () => store.tryIncrement('llm:embed', '2026-12-05', 10, 3)));
    expect(results.filter(Boolean)).toHaveLength(3);
    expect(await store.get('llm:embed', '2026-12-05')).toBe(9);
  });

  it('/health sources.llm: ok → budget_exhausted → unconfigured, and the overall status stays ok', async () => {
    const llm = async () => (await http().get('/api/v1/health').expect(200)).body.data;
    expect((await llm()).sources.llm).toEqual({ provider: 'mock', status: 'ok', callsToday: 0, dailyBudget: 1220, lastErrorCode: null, lastSuccessAt: null });
    await http().post('/api/v1/test/ai/budget').send({ key: 'llm:search', limit: 1 }).expect(201);
    await app.get(AiService).embed(['one query'], 'query');
    const h = await llm();
    expect(h.sources.llm).toMatchObject({ status: 'budget_exhausted', callsToday: 1, dailyBudget: 1021 });
    expect(h.status).toBe('ok');
    await http().post('/api/v1/test/ai/enabled').send({ enabled: false }).expect(201);
    expect((await llm()).sources.llm.status).toBe('unconfigured');
  });

  it('GET /test/ai/calls shows counts and payloads; bad control bodies are refused', async () => {
    await app.get(AiService).embed(['first text', 'second text'], 'document');
    const res = await http().get('/api/v1/test/ai/calls').expect(200);
    expect(res.body.data).toEqual({ counts: { 'news-enrich': 0, 'coin-translate': 0, moderate: 0, 'news-translate': 0, assistant: 0, 'screener-nl': 0, embed: 2 }, payloads: [{ task: 'embed', input: 'first text\n\nsecond text' }] });
    await http().post('/api/v1/test/ai/fail-next').send({ task: 'nope', count: 1 }).expect(400);
    await http().post('/api/v1/test/ai/fail-next').send({ task: 'embed', count: 0 }).expect(400);
    await http().post('/api/v1/test/ai/budget').send({ key: 'email', limit: 1 }).expect(400);
  });
});
