import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from '../helpers/app';

type Coin = { id: string; symbol: string; rank: number; binanceSymbol: string | null; priceUsd: number | null; change24hPct: number | null; categories: string[]; sparkline7d: number[]; marketCapUsd: number };

describe('catalog (real test DB, mock provider)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());
  const api = (path: string) => http().get(`/api/v1${path}`);
  const state = (body: object) => http().post('/api/v1/test/sources/state').send(body).expect(201);
  const run = (job: string) => http().post('/api/v1/test/jobs/run').send({ job }).expect(201);

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await http().post('/api/v1/test/reset').expect(201);
  });

  it('GET /catalog/global: the mock global values, 24h volume change from the 24 h old snapshot, stablecoins', async () => {
    const g = (await api('/catalog/global').expect(200)).body.data;
    expect(g).toMatchObject({ totalMarketCapUsd: 2.04e12, marketCapChange24hPct: -0.61, totalVolumeUsd: 98.08e9, btcDominance: 59, ethDominance: 10, stablecoinMarketCapUsd: 290.26e9, stablecoinChange24hPct: -0.15 });
    expect(typeof g.volumeChange24hPct).toBe('number');
    expect(Math.abs(Date.now() - Date.parse(g.updatedAt))).toBeLessThan(60_000);
  });

  it('GET /catalog/global/history: ranges, ascending, ≤ 400 points, last point = now; range is required', async () => {
    const get = async (range: string) => (await api(`/catalog/global/history?range=${range}`).expect(200)).body.data as { t: number; totalMarketCapUsd: number }[];
    const d1 = await get('1D');
    const w1 = await get('1W');
    const m1 = await get('1M');
    const all = await get('ALL');
    expect(d1).toHaveLength(49); // 24 h at 30 min, both ends included
    expect(w1).toHaveLength(337);
    expect(m1.length).toBeLessThanOrEqual(400);
    expect(m1.length).toBeGreaterThan(300); // 1441 points bucket-averaged
    expect(all.length).toBeLessThanOrEqual(400);
    for (const list of [d1, w1, m1, all]) expect(list.map((p) => p.t)).toEqual([...list.map((p) => p.t)].sort((a, b) => a - b));
    expect(d1[d1.length - 1].totalMarketCapUsd).toBe(2.04e12);
    expect(Object.keys(d1[0]).sort()).toEqual(['btcDominance', 'ethDominance', 'stablecoinMarketCapUsd', 't', 'totalMarketCapUsd', 'totalVolumeUsd']);
    const bad = await api('/catalog/global/history').expect(400);
    expect(bad.body.error.details[0]).toMatchObject({ field: 'range', code: expect.stringMatching(/INVALID_ENUM|REQUIRED/) });
    await api('/catalog/global/history?range=1Y').expect(400);
  });

  it('GET /catalog/coins: by rank, Binance price/24h for coins with a pair (live), CoinGecko for the others', async () => {
    const coins = (await api('/catalog/coins?limit=250').expect(200)).body.data as Coin[];
    expect(coins).toHaveLength(72);
    expect(coins.map((c) => c.rank)).toEqual(coins.map((_, i) => i + 1));
    const tickers = (await api('/market/tickers').expect(200)).body.data as { symbol: string; lastPrice: number; priceChangePercent: number }[];
    const t = (s: string) => tickers.find((x) => x.symbol === s)!;
    const by = (id: string) => coins.find((c) => c.id === id)!;
    expect(by('bitcoin')).toMatchObject({ symbol: 'BTC', binanceSymbol: 'BTCUSDT', priceUsd: t('BTCUSDT').lastPrice, change24hPct: t('BTCUSDT').priceChangePercent });
    expect(by('ethereum')).toMatchObject({ binanceSymbol: 'ETHUSDT', priceUsd: t('ETHUSDT').lastPrice });
    expect(coins.filter((c) => c.binanceSymbol).map((c) => c.binanceSymbol).sort()).toEqual(['ADAUSDT', 'BNBUSDT', 'BTCUSDT', 'DOGEUSDT', 'ETHUSDT', 'LINKUSDT', 'SOLUSDT', 'XRPUSDT']);
    expect(by('tether')).toMatchObject({ binanceSymbol: null, change24hPct: 0.02 });
    expect(by('tether').priceUsd).toBeGreaterThan(0.5);
    expect(by('bitcoin').sparkline7d.length).toBeGreaterThan(10);
    expect(by('binancecoin').categories).toEqual(['layer-1', 'exchange']); // primary category first
    expect(by('dogecoin').categories).toEqual(['meme']);
    expect(by('ripple').categories).toEqual([]);
    expect((await api('/catalog/coins').expect(200)).body.data).toHaveLength(72); // default limit 100
    expect((await api('/catalog/coins?limit=10').expect(200)).body.data).toHaveLength(10);
    for (const bad of ['0', '251', 'x']) await api(`/catalog/coins?limit=${bad}`).expect(400);
  });

  it('a mock tick on a pair changes the catalog price and 24h change at request time', async () => {
    await http().post('/api/v1/test/market/tick').send({ symbol: 'ETHUSDT', price: 4321.5 }).expect(201);
    const eth = ((await api('/catalog/coins?limit=5').expect(200)).body.data as Coin[]).find((c) => c.id === 'ethereum')!;
    expect(eth.priceUsd).toBe(4321.5);
    const t = ((await api('/market/tickers').expect(200)).body.data as { symbol: string; priceChangePercent: number }[]).find((x) => x.symbol === 'ETHUSDT')!;
    expect(eth.change24hPct).toBe(t.priceChangePercent);
  });

  it('GET /catalog/trending: ≤ 6, only coins with a Binance pair (the coin without a pair is skipped), in CoinGecko order', async () => {
    const tr = (await api('/catalog/trending').expect(200)).body.data as { binanceSymbol: string; name: string; rank: number }[];
    expect(tr.map((t) => t.binanceSymbol)).toEqual(['SOLUSDT', 'DOGEUSDT', 'LINKUSDT', 'XRPUSDT', 'ADAUSDT', 'ETHUSDT']);
    expect(tr[0]).toEqual({ binanceSymbol: 'SOLUSDT', name: 'Solana', rank: 7 });
  });

  it('failing source with a cache: jobs report stale, the cached values are still served', async () => {
    await state({ source: 'catalog', failing: true });
    const r = await run('catalog-global');
    expect(r.body.data.status).toMatchObject({ provider: 'mock', status: 'stale', lastErrorCode: 'HTTP_503' });
    expect((await api('/catalog/global').expect(200)).body.data.totalMarketCapUsd).toBe(2.04e12);
    expect((await api('/catalog/coins').expect(200)).body.data.length).toBeGreaterThan(0);
    expect((await run('catalog-trending')).body.data.status.status).toBe('stale');
    expect((await http().get('/api/v1/health')).body.data.sources.catalog.status).toBe('stale');
  });

  it('failing source without a cache: SOURCE_UNAVAILABLE everywhere except the empty history; the next good run recovers', async () => {
    await state({ source: 'catalog', failing: true, clearCache: true });
    expect((await run('catalog-global')).body.data.status.status).toBe('unavailable');
    for (const path of ['/catalog/global', '/catalog/coins', '/catalog/trending']) {
      const res = await api(path).expect(503);
      expect(res.body).toEqual({ success: false, error: { code: 'SOURCE_UNAVAILABLE' } });
    }
    expect((await api('/catalog/global/history?range=1M').expect(200)).body.data).toEqual([]);
    await state({ source: 'catalog', failing: false });
    for (const job of ['catalog-global', 'catalog-markets-1', 'catalog-categories', 'catalog-trending']) await run(job);
    expect((await api('/catalog/global').expect(200)).body.data.totalMarketCapUsd).toBe(2.04e12);
    expect((await api('/catalog/coins?limit=3').expect(200)).body.data).toHaveLength(3);
    expect((await api('/catalog/trending').expect(200)).body.data.length).toBeGreaterThan(0);
  });

  it('after the cache is cleared one catalog-global run stores exactly one snapshot (AC-OVW-02 "collecting data")', async () => {
    await state({ source: 'catalog', failing: false, clearCache: true });
    await run('catalog-global');
    const h = (await api('/catalog/global/history?range=ALL').expect(200)).body.data as unknown[];
    expect(h).toHaveLength(1);
    const g = (await api('/catalog/global').expect(200)).body.data;
    expect(g.volumeChange24hPct).toBeNull(); // no snapshot 23–25 h old
    expect(g.stablecoinMarketCapUsd).toBeNull(); // categories were not fetched since the cache was cleared
  });

  it('the market jobs are idempotent: ranks stay unique and symbol mapping stays one coin per pair', async () => {
    await run('catalog-markets-1');
    await run('catalog-markets-1');
    const coins = (await api('/catalog/coins?limit=250').expect(200)).body.data as Coin[];
    expect(new Set(coins.map((c) => c.rank)).size).toBe(coins.length);
    expect(coins.filter((c) => c.binanceSymbol === 'BTCUSDT')).toHaveLength(1);
    const categories = await run('catalog-category-members');
    expect(categories.body.data.status.status).toBe('ok');
    expect(((await api('/catalog/coins?limit=250')).body.data as Coin[]).find((c) => c.id === 'binancecoin')!.categories).toEqual(['layer-1', 'exchange']);
  });
});
