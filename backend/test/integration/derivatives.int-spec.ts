import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createTestApp } from '../helpers/app';

// Raw fixture values (providers/mock/fixtures; LINKUSDT has no perpetual since 7c: the "pair without a perp" of AC-SYM-04/05): [mark price, funding, open interest in base units]
const PERPS: Record<string, [number, number, number]> = {
  BTCUSDT: [67234.5, 0.0001, 95000],
  ETHUSDT: [3510.25, 0.00005, 1_900_000],
  SOLUSDT: [142.35, 0.0006, 28_000_000],
  XRPUSDT: [0.5234, -0.0002, 2_100_000_000],
  BNBUSDT: [585.1, 0.0001, 1_200_000],
  DOGEUSDT: [0.12345, -0.0009, 9_000_000_000],
  ADAUSDT: [0.4521, 0.00008, 2_400_000_000],
  '1000PEPEUSDT': [0.0123, 0.0001, 60_000_000_000],
};
const EXPECTED_OI = Object.values(PERPS).reduce((s, [mark, , qty]) => s + mark * qty, 0);
const EXPECTED_FUNDING = Object.values(PERPS).reduce((s, [, f]) => s + f, 0) / Object.keys(PERPS).length;

describe('derivatives (real test DB, mock provider)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());
  const summary = () => http().get('/api/v1/derivatives/summary');
  const state = (body: object) => http().post('/api/v1/test/sources/state').send(body).expect(201);
  const run = (job: string) => http().post('/api/v1/test/jobs/run').send({ job }).expect(201);
  const liquidate = (symbol: string, side: 'BUY' | 'SELL', usd: number) => http().post('/api/v1/test/market/liquidation').send({ symbol, side, usd }).expect(201);

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await http().post('/api/v1/test/reset').expect(201);
  });

  it('GET /derivatives/summary: OI in USD of the tracked perps (delivery contracts ignored), mean funding, long/short ratios', async () => {
    const d = (await summary().expect(200)).body.data;
    expect(d.contractsTracked).toBe(8);
    expect(d.openInterestUsd).toBeCloseTo(EXPECTED_OI, 0);
    expect(d.avgFundingRate).toBeCloseTo(EXPECTED_FUNDING, 10);
    expect(d.longShortRatio).toEqual({ BTCUSDT: 1.84, ETHUSDT: 1.52 });
    expect(d.liquidations24h).toEqual({ longUsd: 0, shortUsd: 0, sampled: true });
    expect(Math.abs(Date.now() - Date.parse(d.updatedAt))).toBeLessThan(60_000);
  });

  it('POST /test/market/liquidation: SELL = long liquidated, BUY = short liquidated; totals add up; validated', async () => {
    await liquidate('BTCUSDT', 'SELL', 1_000_000);
    await liquidate('BTCUSDT', 'SELL', 500_000);
    await liquidate('ETHUSDT', 'BUY', 250_000);
    expect((await summary().expect(200)).body.data.liquidations24h).toEqual({ longUsd: 1_500_000, shortUsd: 250_000, sampled: true });
    const rows = await app.get(PrismaService).liquidationBucket.findMany({ orderBy: { symbol: 'asc' } });
    expect(rows.map((r) => [r.symbol, Number(r.longUsd), Number(r.shortUsd)])).toEqual([['BTCUSDT', 1_500_000, 0], ['ETHUSDT', 0, 250_000]]);
    const bad = await http().post('/api/v1/test/market/liquidation').send({ symbol: 'BTCUSDT', side: 'HOLD', usd: -1 }).expect(400);
    expect(bad.body.error.details.map((x: { field: string }) => x.field).sort()).toEqual(['side', 'usd']);
  });

  it('liquidations older than 24 h are not in the total; the daily cleanup removes buckets older than 35 days', async () => {
    const prisma = app.get(PrismaService);
    const hour = 3_600_000;
    const now = Math.floor(Date.now() / hour) * hour;
    await prisma.liquidationBucket.createMany({
      data: [
        { symbol: 'BTCUSDT', hourStart: new Date(now - 30 * hour), longUsd: 111, shortUsd: 0 },
        { symbol: 'BTCUSDT', hourStart: new Date(now - 36 * 24 * hour), longUsd: 222, shortUsd: 0 },
      ],
    });
    expect((await summary().expect(200)).body.data.liquidations24h.longUsd).toBe(0);
    await run('liquidations-cleanup');
    expect(await prisma.liquidationBucket.count()).toBe(1); // the 36-day-old bucket is gone, the 30-hour-old one stays
  });

  it('failing source with a cache: stale, last values and liquidations still served; recovery with a good run', async () => {
    await state({ source: 'derivatives', failing: true });
    const r = await run('derivatives-tickers');
    expect(r.body.data.status).toMatchObject({ provider: 'mock', status: 'stale', lastErrorCode: 'HTTP_503' });
    expect((await summary().expect(200)).body.data.contractsTracked).toBe(8);
    await state({ source: 'derivatives', failing: false });
    expect((await run('derivatives-tickers')).body.data.status.status).toBe('ok');
  });

  it('failing source without a cache: SOURCE_UNAVAILABLE until a run succeeds', async () => {
    await state({ source: 'derivatives', failing: true, clearCache: true });
    expect((await run('derivatives-funding')).body.data.status.status).toBe('unavailable');
    expect((await summary().expect(503)).body).toEqual({ success: false, error: { code: 'SOURCE_UNAVAILABLE' } });
    await state({ source: 'derivatives', failing: false });
    await run('derivatives-funding');
    await run('derivatives-tickers');
    expect((await summary().expect(200)).body.data.contractsTracked).toBe(8);
  });

  it('derivatives-daily job: 30 days per contract on the first run, rows in derivatives_daily, LINKUSDT (no perp) has none', async () => {
    const prisma = app.get(PrismaService);
    const rows = await prisma.derivativesDaily.groupBy({ by: ['symbol'], _count: { _all: true } });
    expect(rows.map((r) => r.symbol).sort()).toEqual(['1000PEPEUSDT', 'ADAUSDT', 'BNBUSDT', 'BTCUSDT', 'DOGEUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT']);
    expect(rows.every((r) => r._count._all === 30)).toBe(true);
    const btc = await prisma.derivativesDaily.findFirst({ where: { symbol: 'BTCUSDT' }, orderBy: { day: 'desc' } });
    expect(btc!.day.getTime()).toBe(Math.floor(Date.now() / 86_400_000) * 86_400_000);
    // a second run only touches the last days: still 30 rows
    await run('derivatives-daily');
    expect(await prisma.derivativesDaily.count({ where: { symbol: 'BTCUSDT' } })).toBe(30);
  });
});
