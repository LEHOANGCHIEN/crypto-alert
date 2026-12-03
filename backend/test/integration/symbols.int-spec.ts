import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { CoinProfileService, PROFILES_PER_DAY } from '../../src/modules/catalog/coin-profile.service';
import { createTestApp } from '../helpers/app';

describe('symbols API (mock providers, real DB)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());
  const get = (path: string) => http().get(`/api/v1/symbols/${path}`);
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

  it('every endpoint: unknown / non-USDT symbol → SYMBOL_NOT_FOUND, bad format / enum → VALIDATION_ERROR', async () => {
    for (const path of ['overview', 'profile', 'market-cap-history?range=1M', 'technicals?interval=1d', 'seasonals', 'derivatives', 'pairs']) {
      expect((await get(`FAKEUSDT/${path}`).expect(404)).body.error.code).toBe('SYMBOL_NOT_FOUND');
      expect((await get(`ETHBTC/${path}`).expect(404)).body.error.code).toBe('SYMBOL_NOT_FOUND');
    }
    expect((await get('BTC-USDT/overview').expect(400)).body.error.code).toBe('VALIDATION_ERROR');
    expect((await get('BTCUSDT/technicals?interval=15m').expect(400)).body.error.code).toBe('VALIDATION_ERROR');
    expect((await get('BTCUSDT/technicals').expect(400)).body.error.code).toBe('VALIDATION_ERROR');
    expect((await get('BTCUSDT/market-cap-history?range=5Y').expect(400)).body.error.code).toBe('VALIDATION_ERROR');
  });

  it('overview: ticker fields + CoinGecko fields + futures fields + volume today vs 30-day mean', async () => {
    const o = (await get('btcusdt/overview').expect(200)).body.data;
    expect(o).toMatchObject({ symbol: 'BTCUSDT', name: 'Bitcoin', rank: 1, hasMarketCapHistory: true });
    expect(typeof o.lastPrice).toBe('number');
    expect(o.marketCapUsd).toBeGreaterThan(0);
    expect(o.athChangePct).toBeCloseTo((o.lastPrice / o.athUsd - 1) * 100, 8);
    expect(o.high52w).toBeGreaterThan(o.low52w);
    expect(o.openInterestUsd).toBeCloseTo(67234.5 * 95000, 0);
    expect(o.fundingRate).toBe(0.0001);
    expect(o.nextFundingTime).toBeGreaterThan(Date.now());
    expect(o.nextFundingTime % (8 * 3_600_000)).toBe(0);
    // volume: open daily candle vs the mean of the last 30 closed daily candles
    const k = (await http().get('/api/v1/market/klines?symbol=BTCUSDT&interval=1d&limit=1000').expect(200)).body.data as { isClosed: boolean; quoteVolume: number }[];
    const closed = k.filter((c) => c.isClosed).slice(-30);
    expect(o.volumeTodayQuote).toBeCloseTo(k[k.length - 1].quoteVolume, 4);
    expect(o.volumeAvg30dQuote).toBeCloseTo(closed.reduce((s, c) => s + c.quoteVolume, 0) / 30, 4);
    expect(o.high52w).toBeCloseTo(Math.max(...(k.slice(-365) as unknown as { high: number }[]).map((c) => c.high)), 6);
  });

  it('pair without a perpetual / without market-cap history: futures fields and hasMarketCapHistory degrade', async () => {
    const o = (await get('LINKUSDT/overview').expect(200)).body.data;
    expect(o).toMatchObject({ name: 'Chainlink', openInterestUsd: null, fundingRate: null, nextFundingTime: null, hasMarketCapHistory: false });
  });

  it('profile: plain text description (HTML stripped), safe links only; coin without profile / unmapped pair → all null', async () => {
    const p = (await get('BTCUSDT/profile').expect(200)).body.data;
    expect(p).toMatchObject({ coingeckoId: 'bitcoin', homepageUrl: 'https://bitcoin.org', sourceCodeUrl: 'https://github.com/bitcoin/bitcoin', explorerUrl: 'https://blockchain.info/', whitepaperUrl: 'https://bitcoin.org/bitcoin.pdf', hashingAlgorithm: 'SHA-256', genesisDate: '2009-01-03' });
    expect(p.description).toContain('Bitcoin is the first successful internet money');
    expect(p.description).not.toMatch(/<\/?(a|script|p|br)[\s>]|alert\(1\)|&amp;|&nbsp;|&lt;/i); // tags and the script body are gone, entities decoded
    expect(p.description).toContain('Fees & rewards <halve> every 210,000 blocks'); // entities decoded, kept as text
    expect(p.description.length).toBeLessThanOrEqual(3000);
    // Phase 7c2 (O1): Vietnamese text next to the English one, same plain-text rules; ETH has none
    expect(p.descriptionVi).toContain('Bitcoin là đồng tiền điện tử thành công đầu tiên');
    expect(p.descriptionVi).not.toMatch(/<\/?(a|script|p|br)[\s>]|&amp;|&nbsp;|&lt;/i);
    expect(p.descriptionVi).toContain('Phí & phần thưởng <halve> giảm một nửa');
    expect(p.descriptionVi.length).toBeLessThanOrEqual(3000);
    expect(p.description).toContain('Bitcoin is the first successful internet money'); // English stays English
    expect((await get('ETHUSDT/profile').expect(200)).body.data).toMatchObject({ descriptionVi: null });
    expect((await get('ETHUSDT/profile').expect(200)).body.data.description).toContain('Ethereum is a global');
    expect((await get('ETHUSDT/profile').expect(200)).body.data.whitepaperUrl).toBeNull(); // javascript: URL dropped
    expect((await get('LINKUSDT/profile').expect(200)).body.data).toMatchObject({ coingeckoId: 'chainlink', description: null, descriptionVi: null, homepageUrl: null, hashingAlgorithm: null, updatedAt: expect.any(String) }); // an empty row marks "asked, CoinGecko has nothing"
    await state({ source: 'catalog', failing: false, clearCache: true });
    expect((await get('BTCUSDT/profile').expect(200)).body.data).toEqual({ coingeckoId: null, homepageUrl: null, sourceCodeUrl: null, explorerUrl: null, whitepaperUrl: null, description: null, descriptionVi: null, descriptionViSource: null, hashingAlgorithm: null, genesisDate: null, updatedAt: null });
    expect((await get('BTCUSDT/overview').expect(200)).body.data).toMatchObject({ name: null, rank: null, marketCapUsd: null, hasMarketCapHistory: false });
  });

  it('market-cap history: ascending daily points per range, [] for a coin without history, first run 365 days', async () => {
    const day = 86_400_000;
    const ranges: Record<string, number> = { '1M': 30, '3M': 90, '6M': 180, '1Y': 365 };
    for (const [range, days] of Object.entries(ranges)) {
      const pts = (await get(`BTCUSDT/market-cap-history?range=${range}`).expect(200)).body.data as { t: number; marketCapUsd: number }[];
      expect(pts.length).toBeGreaterThanOrEqual(days);
      expect(pts.length).toBeLessThanOrEqual(days + 1);
      for (let i = 1; i < pts.length; i++) expect(pts[i].t - pts[i - 1].t).toBe(day);
    }
    const ytd = (await get('BTCUSDT/market-cap-history?range=YTD').expect(200)).body.data as { t: number }[];
    expect(ytd[0].t).toBeGreaterThanOrEqual(Date.UTC(new Date().getUTCFullYear(), 0, 1));
    expect((await get('SOLUSDT/market-cap-history?range=1M').expect(200)).body.data).toEqual([]);
    // a second run (days=2) adds nothing new but keeps the table consistent
    await run('coin-market-cap-history');
    expect(((await get('BTCUSDT/market-cap-history?range=1Y').expect(200)).body.data as unknown[]).length).toBeLessThanOrEqual(366);
  });

  it('technicals: SPEC §4.2 groups for 1h / 4h / 1d / 1w; counts add up; summary counts = MA + oscillator counts', async () => {
    for (const interval of ['1h', '4h', '1d', '1w']) {
      const t = (await get(`BTCUSDT/technicals?interval=${interval}`).expect(200)).body.data;
      expect(t.interval).toBe(interval);
      expect(t.movingAverages.items).toHaveLength(12);
      expect(t.oscillators.items).toHaveLength(7);
      for (const g of [t.movingAverages, t.oscillators]) expect(g.buy + g.neutral + g.sell).toBe(g.items.filter((i: { action: unknown }) => i.action !== null).length);
      expect(t.summary).toMatchObject({ buy: t.movingAverages.buy + t.oscillators.buy, neutral: t.movingAverages.neutral + t.oscillators.neutral, sell: t.movingAverages.sell + t.oscillators.sell });
      expect(t.summary.score).toBeCloseTo((t.movingAverages.score + t.oscillators.score) / 2, 10);
      expect(Math.abs(Date.now() - t.computedAt)).toBeLessThan(60_000);
    }
  });

  it('technicals 1d equal the screener rating of the same pair (one implementation, one input window)', async () => {
    const t = (await get('ETHUSDT/technicals?interval=1d').expect(200)).body.data;
    const rows = (await http().get('/api/v1/screener').expect(200)).body.data.rows as { symbol: string; techRating: string; maRating: string; oscRating: string }[];
    const eth = rows.find((r) => r.symbol === 'ETHUSDT')!;
    expect(t.summary.rating).toBe(eth.techRating);
    expect(t.movingAverages.rating).toBe(eth.maRating);
    expect(t.oscillators.rating).toBe(eth.oscRating);
  });

  it('seasonals: ≤ 5 years newest first, 12 months, average and positive share, current month flagged partial', async () => {
    const s = (await get('BTCUSDT/seasonals').expect(200)).body.data;
    expect(s.years.length).toBeGreaterThanOrEqual(1);
    expect(s.years.length).toBeLessThanOrEqual(5);
    expect(s.years[0].year).toBe(new Date().getUTCFullYear());
    expect(s.years[0].partialMonth).toBe(new Date().getUTCMonth());
    for (const y of s.years) expect(y.months).toHaveLength(12);
    expect(s.average).toHaveLength(12);
    expect(s.positiveShare).toHaveLength(12);
    const years = s.years.map((y: { year: number }) => y.year);
    expect(years).toEqual([...years].sort((a, b) => b - a));
  });

  it('derivatives: 30-day history of the daily job, 24 hourly and 7 daily liquidation buckets, sampled liquidation shows up', async () => {
    await http().post('/api/v1/test/market/liquidation').send({ symbol: 'BTCUSDT', side: 'SELL', usd: 1_000_000 }).expect(201);
    await http().post('/api/v1/test/market/liquidation').send({ symbol: 'BTCUSDT', side: 'BUY', usd: 250_000 }).expect(201);
    const d = (await get('BTCUSDT/derivatives').expect(200)).body.data;
    expect(d.hasPerp).toBe(true);
    expect(d.fundingRate).toBe(0.0001);
    expect(d.oiHistory).toHaveLength(30);
    expect(d.fundingHistory).toHaveLength(30);
    expect(d.longShortHistory).toHaveLength(30);
    expect(d.oiChange30dPct).toBeCloseTo(((d.openInterestUsd - d.oiHistory[0].value) / d.oiHistory[0].value) * 100, 8);
    expect(d.liquidations24hHourly).toHaveLength(24);
    expect(d.liquidations7dDaily).toHaveLength(7);
    const sum = (xs: { longUsd: number; shortUsd: number }[]) => xs.reduce((a, x) => [a[0] + x.longUsd, a[1] + x.shortUsd], [0, 0]);
    expect(sum(d.liquidations24hHourly)).toEqual([1_000_000, 250_000]);
    expect(sum(d.liquidations7dDaily)).toEqual([1_000_000, 250_000]);
    expect(d.liquidations24hHourly[23].longUsd).toBe(1_000_000); // the current hour is the last bucket
  });

  it('derivatives: a pair without a perp → hasPerp false and everything else empty; a source that never loaded → SOURCE_UNAVAILABLE', async () => {
    expect((await get('LINKUSDT/derivatives').expect(200)).body.data).toEqual({ hasPerp: false, openInterestUsd: null, oiChange30dPct: null, fundingRate: null, nextFundingTime: null, oiHistory: [], fundingHistory: [], longShortHistory: [], liquidations24hHourly: [], liquidations7dDaily: [] });
    await state({ source: 'derivatives', failing: true, clearCache: true });
    expect((await get('BTCUSDT/derivatives').expect(503)).body.error.code).toBe('SOURCE_UNAVAILABLE');
  });

  it('pairs: every spot pair of the base asset from the all-market store, USDT volume converted only through its own USDT pair', async () => {
    const btc = (await get('BTCUSDT/pairs').expect(200)).body.data as { symbol: string; quoteAsset: string; quoteVolumeUsdt: number | null }[];
    expect(btc.map((p) => p.symbol)).toEqual(['BTCUSDT', 'BTCUSDC']);
    expect(btc[0].quoteVolumeUsdt).toBe(900_000_000); // own USDT volume
    expect(btc[1]).toMatchObject({ quoteAsset: 'USDC', quoteVolumeUsdt: null }); // no USDCUSDT pair: never assumed 1:1
    const eth = (await get('ETHUSDT/pairs').expect(200)).body.data as { symbol: string; quoteVolume: number; quoteVolumeUsdt: number; lastPrice: number }[];
    expect(eth.map((p) => p.symbol)).toEqual(['ETHBTC', 'ETHUSDT']); // sorted by USDT volume: 999M BTC-quoted volume is worth far more
    expect(eth.map((p) => p.symbol).sort()).toEqual(['ETHBTC', 'ETHUSDT']);
    const btcUsdt = (await http().get('/api/v1/market/tickers').expect(200)).body.data.find((t: { symbol: string }) => t.symbol === 'BTCUSDT');
    const ethbtc = eth.find((p) => p.symbol === 'ETHBTC')!;
    expect(ethbtc.quoteVolumeUsdt).toBeCloseTo(ethbtc.quoteVolume * btcUsdt.lastPrice, 2);
    // a mock tick on the USDT pair is reflected (same stream feeds both stores)
    await http().post('/api/v1/test/market/tick').send({ symbol: 'ETHUSDT', price: 4000 }).expect(201);
    const after = (await get('ETHUSDT/pairs').expect(200)).body.data as { symbol: string; lastPrice: number }[];
    expect(after.find((p) => p.symbol === 'ETHUSDT')!.lastPrice).toBe(4000);
  });

  it('jobs: profiles are fetched once (nothing due afterwards, empty row for a coin CoinGecko does not know), daily allowance is 25', async () => {
    const svc = app.get(CoinProfileService);
    expect(PROFILES_PER_DAY).toBe(25);
    expect(await svc.profilesDue()).toEqual([]); // the reset already fetched the 8 mapped coins
    await run('coin-profiles');
    expect(await svc.profilesDue()).toEqual([]);
    await state({ source: 'catalog', failing: true });
    expect((await run('coin-market-cap-history')).body.data.ok).toBe(true); // a failing source never throws out of a job
  });
});
