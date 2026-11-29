import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { technicalRating } from '../../src/modules/screener/rating';
import type { ScreenerRow } from '../../src/modules/screener/screener.service';
import { createTestApp } from '../helpers/app';

describe('screener (real test DB, mock providers)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());
  const screener = async () => (await http().get('/api/v1/screener').expect(200)).body.data as { rows: ScreenerRow[]; updatedAt: string };
  const row = (rows: ScreenerRow[], symbol: string) => rows.find((r) => r.symbol === symbol)!;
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

  it('one row per TRADING USDT pair (the 8 mock pairs, none of ETHBTC / BTCUSDC), ordered by 24h quote volume', async () => {
    const { rows, updatedAt } = await screener();
    expect(rows.map((r) => r.symbol)).toEqual(['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'BNBUSDT', 'DOGEUSDT', 'ADAUSDT', 'LINKUSDT']);
    expect(Math.abs(Date.now() - Date.parse(updatedAt))).toBeLessThan(60_000);
    const tickers = (await http().get('/api/v1/market/tickers')).body.data as { symbol: string; lastPrice: number; priceChangePercent: number; quoteVolume: number }[];
    for (const r of rows) {
      const t = tickers.find((x) => x.symbol === r.symbol)!;
      expect([r.lastPrice, r.change24hPct, r.quoteVolume]).toEqual([t.lastPrice, t.priceChangePercent, t.quoteVolume]);
    }
  });

  it('catalog, derivatives and indicator fields are filled from their caches', async () => {
    const { rows } = await screener();
    const eth = row(rows, 'ETHUSDT');
    expect(eth).toMatchObject({ baseAsset: 'ETH', name: 'Ethereum', coingeckoId: 'ethereum', category: 'layer-1', change7dPct: -4.1, fundingRate: 0.00005 });
    expect(eth.marketCapUsd).toBeCloseTo(420e9, -3);
    expect(row(rows, 'BTCUSDT')).toMatchObject({ category: null, maxSupply: 21e6, fundingRate: 0.0001 });
    expect(row(rows, 'BTCUSDT').openInterestUsd).toBeCloseTo(67234.5 * 95000, 0);
    expect(row(rows, 'DOGEUSDT').category).toBe('meme');
    expect(row(rows, 'BNBUSDT').category).toBe('layer-1'); // primary category = first match in our order
    expect(row(rows, 'SOLUSDT').liquidations24hUsd).toBeNull();
    for (const r of rows) expect(r.techRating).not.toBeNull();
  });

  it('indicators equal technicalRating() over the 1d klines the API serves (SPEC §4.2)', async () => {
    const { rows } = await screener();
    for (const symbol of ['BTCUSDT', 'ETHUSDT']) {
      const klines = (await http().get(`/api/v1/market/klines?symbol=${symbol}&interval=1d&limit=365`).expect(200)).body.data as { high: number; low: number; close: number }[];
      expect(klines.length).toBeGreaterThanOrEqual(200);
      const expected = technicalRating(klines);
      const r = row(rows, symbol);
      expect(r.rsi14).toBeCloseTo(expected.rsi14!, 6);
      expect(r.sma50).toBeCloseTo(expected.sma50!, 6);
      expect(r.sma200).toBeCloseTo(expected.sma200!, 6);
      expect([r.techRating, r.maRating, r.oscRating]).toEqual([expected.rating, expected.maRating, expected.oscRating]);
      expect(r.high52w).toBeCloseTo(expected.high52w!, 6);
      expect(r.low52w).toBeCloseTo(expected.low52w!, 6);
    }
  });

  it('mock fixtures give the presets their data: ADAUSDT oversold, SOLUSDT overbought, extreme funding on DOGE and SOL', async () => {
    const { rows } = await screener();
    expect(rows.filter((r) => r.rsi14 !== null && r.rsi14 < 30).map((r) => r.symbol)).toEqual(['ADAUSDT']);
    expect(rows.filter((r) => r.rsi14 !== null && r.rsi14 > 70).map((r) => r.symbol)).toEqual(['SOLUSDT']);
    expect(rows.filter((r) => r.fundingRate !== null && Math.abs(r.fundingRate) >= 0.0005).map((r) => r.symbol).sort()).toEqual(['DOGEUSDT', 'SOLUSDT']);
    expect(rows.filter((r) => (r.marketCapUsd ?? 0) > 10e9).map((r) => r.symbol).sort()).toEqual(['ADAUSDT', 'BNBUSDT', 'BTCUSDT', 'DOGEUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT']);
  });

  it('a liquidation shows up in the pair row at once (cache rebuilt, not waiting 30 s)', async () => {
    expect(row((await screener()).rows, 'BTCUSDT').liquidations24hUsd).toBeNull();
    await http().post('/api/v1/test/market/liquidation').send({ symbol: 'BTCUSDT', side: 'SELL', usd: 12345 }).expect(201);
    await http().post('/api/v1/test/jobs/run').send({ job: 'derivatives-tickers' }).expect(201); // a source event rebuilds the cache
    expect(row((await screener()).rows, 'BTCUSDT').liquidations24hUsd).toBe(12345);
  });

  it('works when every non-Binance source is down: their fields are null, prices stay', async () => {
    await state({ source: 'catalog', failing: true, clearCache: true });
    await state({ source: 'derivatives', failing: true, clearCache: true });
    const { rows } = await screener();
    expect(rows).toHaveLength(8);
    const btc = row(rows, 'BTCUSDT');
    expect(btc).toMatchObject({ name: null, coingeckoId: null, category: null, marketCapUsd: null, fdvUsd: null, circulatingSupply: null, maxSupply: null, change7dPct: null, change30dPct: null, change1yPct: null, fundingRate: null, openInterestUsd: null, liquidations24hUsd: null });
    expect(btc.lastPrice).toBeGreaterThan(0);
    expect(btc.rsi14).not.toBeNull(); // indicators come from Binance spot klines
  });
});
