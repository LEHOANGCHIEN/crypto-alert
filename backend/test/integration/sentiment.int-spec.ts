import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from '../helpers/app';

const dayOffset = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

describe('sentiment (real test DB, mock provider)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());
  const fg = (q = '') => http().get(`/api/v1/sentiment/fear-greed${q}`);
  const state = (body: object) => http().post('/api/v1/test/sources/state').send(body).expect(201);

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await http().post('/api/v1/test/reset').expect(201);
  });

  it('GET /sentiment/fear-greed: current, yesterday, last week, ascending 30-day history (default)', async () => {
    const res = await fg().expect(200);
    const d = res.body.data;
    expect(d.current).toEqual({ value: 18, classification: 'EXTREME_FEAR', day: dayOffset(0) });
    expect(d.yesterday).toBe(22);
    expect(d.lastWeek).toBe(31);
    expect(d.history).toHaveLength(30);
    expect(d.history[29]).toEqual({ day: dayOffset(0), value: 18 });
    const days = d.history.map((h: { day: string }) => h.day);
    expect([...days].sort()).toEqual(days);
  });

  it('days query: 1–60, validated; yesterday/last week do not depend on it', async () => {
    const one = (await fg('?days=1').expect(200)).body.data;
    expect(one.history).toHaveLength(1);
    expect(one.yesterday).toBe(22);
    expect((await fg('?days=60').expect(200)).body.data.history).toHaveLength(60);
    for (const bad of ['0', '61', 'abc']) {
      const res = await fg(`?days=${bad}`).expect(400);
      expect(res.body.error).toMatchObject({ code: 'VALIDATION_ERROR', details: [{ field: 'days', code: expect.stringMatching(/OUT_OF_RANGE|INVALID_TYPE/) }] });
    }
  });

  it('failing source with a cache: job run → stale, cached values still served', async () => {
    await state({ source: 'sentiment', failing: true });
    const run = await http().post('/api/v1/test/jobs/run').send({ job: 'sentiment-fear-greed' }).expect(201);
    expect(run.body.data.status).toMatchObject({ provider: 'mock', status: 'stale', lastErrorCode: 'HTTP_503' });
    expect((await fg().expect(200)).body.data.current.value).toBe(18);
    expect((await http().get('/api/v1/health')).body.data.sources.sentiment.status).toBe('stale');
  });

  it('failing source without a cache → unavailable and SOURCE_UNAVAILABLE; recovers with the next successful run', async () => {
    await state({ source: 'sentiment', failing: true, clearCache: true });
    const run = await http().post('/api/v1/test/jobs/run').send({ job: 'sentiment-fear-greed' }).expect(201);
    expect(run.body.data.status).toMatchObject({ status: 'unavailable', lastErrorCode: 'HTTP_503' });
    const res = await fg().expect(503);
    expect(res.body).toEqual({ success: false, error: { code: 'SOURCE_UNAVAILABLE' } });
    await state({ source: 'sentiment', failing: false });
    const ok = await http().post('/api/v1/test/jobs/run').send({ job: 'sentiment-fear-greed' }).expect(201);
    expect(ok.body.data.status).toMatchObject({ status: 'ok', lastErrorCode: null });
    expect((await fg().expect(200)).body.data.history).toHaveLength(30);
  });
});
