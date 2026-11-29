import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { PrismaCallCounterStore } from '../../src/modules/sources/call-counter.store';
import { CallBudgetService } from '../../src/modules/sources/call-budget.service';
import { MockSourceControl } from '../../src/modules/sources/mock-source-control';
import { createTestApp } from '../helpers/app';

describe('sources infrastructure (real test DB)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await http().post('/api/v1/test/reset').expect(201);
  });

  it('GET /health lists the three sources (mock: ok) with the budget of the catalog', async () => {
    const res = await http().get('/api/v1/health').expect(200);
    const { sources, status } = res.body.data;
    expect(status).toBe('ok');
    expect(sources.catalog).toMatchObject({ provider: 'mock', status: 'ok', lastErrorCode: null, callsToday: 0, dailyBudget: 300 });
    expect(sources.derivatives).toMatchObject({ provider: 'mock', status: 'ok' });
    expect(sources.sentiment).toMatchObject({ provider: 'mock', status: 'ok' });
  });

  it('POST /test/sources/state validates its body and flips the mock failure switch', async () => {
    const bad = await http().post('/api/v1/test/sources/state').send({ source: 'nope', failing: 'yes' }).expect(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
    expect(bad.body.error.details.map((d: { field: string }) => d.field).sort()).toEqual(['failing', 'source']);
    await http().post('/api/v1/test/sources/state').send({ source: 'catalog', failing: true }).expect(201);
    expect(() => app.get(MockSourceControl).assertWorking('catalog')).toThrow('HTTP_503');
    expect(() => app.get(MockSourceControl).assertWorking('sentiment')).not.toThrow();
    await http().post('/api/v1/test/reset').expect(201); // reset switches every source back on
    expect(() => app.get(MockSourceControl).assertWorking('catalog')).not.toThrow();
  });

  it('POST /test/jobs/run: unknown job → NOT_FOUND', async () => {
    const res = await http().post('/api/v1/test/jobs/run').send({ job: 'no-such-job' }).expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('daily budget guard on the real counter table: atomic, per UTC day, resets with /test/reset', async () => {
    const store = app.get(PrismaCallCounterStore);
    expect(await store.tryIncrement('coingecko', '2026-11-29', 2)).toBe(true);
    expect(await store.tryIncrement('coingecko', '2026-11-29', 2)).toBe(true);
    expect(await store.tryIncrement('coingecko', '2026-11-29', 2)).toBe(false);
    expect(await store.get('coingecko', '2026-11-29')).toBe(2);
    expect(await store.tryIncrement('coingecko', '2026-11-30', 2)).toBe(true); // another day, fresh budget
    // concurrent calls never exceed the budget
    const results = await Promise.all(Array.from({ length: 10 }, () => store.tryIncrement('coingecko', '2026-12-01', 4)));
    expect(results.filter(Boolean)).toHaveLength(4);
    expect(await store.get('coingecko', '2026-12-01')).toBe(4);
    await http().post('/api/v1/test/reset').expect(201);
    expect(await app.get(PrismaService).sourceCallCounter.count()).toBe(0);
  });

  it('exhausted budget flags the catalog in /health but never changes the overall status', async () => {
    const budget = app.get(CallBudgetService);
    const store = app.get(PrismaCallCounterStore);
    const day = new Date().toISOString().slice(0, 10);
    for (let i = 0; i < budget.dailyBudget; i++) await store.tryIncrement('coingecko', day, budget.dailyBudget);
    await expect(budget.consume()).rejects.toMatchObject({ code: 'BUDGET_EXHAUSTED' });
    const res = await http().get('/api/v1/health').expect(200);
    expect(res.body.data.sources.catalog).toMatchObject({ status: 'budget_exhausted', callsToday: budget.dailyBudget });
    expect(res.body.data.status).toBe('ok');
  });
});
