import { describe, expect, it } from 'vitest';
import type { ScreenerRow } from '../../../shared/api/types';
import { columnValue, TAB_COLUMNS } from './columns';
import { filterRows, isLowLiquidity, LOW_LIQUIDITY_USDT, matches, sortRows } from './filters';
import { customize, nextSort, parseState, PRESETS, PRESET_IDS, titleKey, toSearchParams, withPreset } from './state';

const row = (symbol: string, o: Partial<ScreenerRow> = {}): ScreenerRow => ({
  symbol, baseAsset: symbol.replace('USDT', ''), name: null, coingeckoId: null, category: null, lastPrice: 1, change24hPct: 0, quoteVolume: 0, marketCapUsd: null, fdvUsd: null,
  circulatingSupply: null, maxSupply: null, change7dPct: null, change30dPct: null, change1yPct: null, high52w: null, low52w: null, rsi14: null, sma50: null, sma200: null,
  techRating: null, maRating: null, oscRating: null, fundingRate: null, openInterestUsd: null, liquidations24hUsd: null, ...o,
});

const ROWS = [
  row('BTCUSDT', { lastPrice: 67000, change24hPct: -1, change7dPct: -3, quoteVolume: 9e8, marketCapUsd: 1.2e12, rsi14: 45, fundingRate: 0.0001, techRating: 'NEUTRAL', category: null, high52w: 70000, low52w: 30000 }),
  row('ETHUSDT', { lastPrice: 3500, change24hPct: 2, change7dPct: 6, quoteVolume: 4e8, marketCapUsd: 4.2e11, rsi14: 62, fundingRate: -0.0002, techRating: 'BUY', category: 'layer-1' }),
  row('ADAUSDT', { lastPrice: 0.45, change24hPct: -12, change7dPct: -15, quoteVolume: 2e7, marketCapUsd: 5e8, rsi14: 25, fundingRate: -0.0009, techRating: 'STRONG_SELL', category: 'layer-1', high52w: 0.5, low52w: 0.2 }),
  row('NEWUSDT', { lastPrice: 120, change24hPct: 11, quoteVolume: 8e5 }), // no catalog, no indicators, no derivatives
  row('SOLUSDT', { lastPrice: 142, change24hPct: 0.5, quoteVolume: 1.2e8, marketCapUsd: 7e10, rsi14: 75, fundingRate: 0.0006, techRating: 'STRONG_BUY', category: 'layer-1', high52w: 145, low52w: 20 }),
];
const symbols = (rows: ScreenerRow[]) => rows.map((r) => r.symbol);

describe('filters (AC-SCR-02)', () => {
  it('market cap buckets; a row without market cap never matches a cap filter', () => {
    expect(symbols(filterRows(ROWS, { cap: 'gt10b' }))).toEqual(['BTCUSDT', 'ETHUSDT', 'SOLUSDT']);
    expect(symbols(filterRows(ROWS, { cap: '100m-1b' }))).toEqual(['ADAUSDT']);
    expect(symbols(filterRows(ROWS, { cap: 'lt100m' }))).toEqual([]);
    expect(symbols(filterRows(ROWS, { cap: 'lt1b' }))).toEqual(['ADAUSDT']);
    expect(symbols(filterRows(ROWS, { cap: '1b-10b' }))).toEqual([]);
  });
  it('24h and 7d change chips', () => {
    expect(symbols(filterRows(ROWS, { ch24: 'gt10' }))).toEqual(['NEWUSDT']);
    expect(symbols(filterRows(ROWS, { ch24: 'gt0' }))).toEqual(['ETHUSDT', 'NEWUSDT', 'SOLUSDT']);
    expect(symbols(filterRows(ROWS, { ch24: 'ltm10' }))).toEqual(['ADAUSDT']);
    expect(symbols(filterRows(ROWS, { ch7d: 'gt5' }))).toEqual(['ETHUSDT']); // NEWUSDT has no 7d value → excluded
    expect(symbols(filterRows(ROWS, { ch7d: 'lt0' }))).toEqual(['BTCUSDT', 'ADAUSDT']);
  });
  it('price, volume, RSI, funding, rating and category', () => {
    expect(symbols(filterRows(ROWS, { price: 'lt1' }))).toEqual(['ADAUSDT']);
    expect(symbols(filterRows(ROWS, { price: '1-100' }))).toEqual([]);
    expect(symbols(filterRows([...ROWS, row('MIDUSDT', { lastPrice: 50 })], { price: '1-100' }))).toEqual(['MIDUSDT']);
    expect(symbols(filterRows(ROWS, { price: 'gt100' }))).toEqual(['BTCUSDT', 'ETHUSDT', 'NEWUSDT', 'SOLUSDT']);
    expect(symbols(filterRows(ROWS, { vol: 'gt100m' }))).toEqual(['BTCUSDT', 'ETHUSDT', 'SOLUSDT']);
    expect(symbols(filterRows(ROWS, { rsi: '30-70' }))).toEqual(['BTCUSDT', 'ETHUSDT']);
    expect(symbols(filterRows(ROWS, { funding: 'lt0' }))).toEqual(['ETHUSDT', 'ADAUSDT']);
    expect(symbols(filterRows(ROWS, { funding: 'gt0' }))).toEqual(['BTCUSDT', 'SOLUSDT']);
    expect(symbols(filterRows(ROWS, { rating: ['BUY', 'STRONG_BUY'] }))).toEqual(['ETHUSDT', 'SOLUSDT']);
    expect(symbols(filterRows(ROWS, { cat: ['layer-1'] }))).toEqual(['ETHUSDT', 'ADAUSDT', 'SOLUSDT']);
    expect(symbols(filterRows(ROWS, { cat: ['layer-1'], rating: ['BUY'] }))).toEqual(['ETHUSDT']); // filters combine with AND
  });
  it('preset-only filters: extreme funding (|f| ≥ 0.05 %), near 52w high / low', () => {
    expect(symbols(filterRows(ROWS, { funding: 'extreme' }))).toEqual(['ADAUSDT', 'SOLUSDT']);
    expect(symbols(filterRows(ROWS, { near: 'high' }))).toEqual(['BTCUSDT', 'SOLUSDT']); // 67000 ≥ 0.95 × 70000 and 142 ≥ 0.95 × 145
    expect(matches(ROWS[0], { near: 'high' })).toBe(true);
    expect(symbols(filterRows(ROWS, { near: 'low' }))).toEqual([]);
  });
});

describe('sorting (AC-SCR-02)', () => {
  it('descending / ascending, null values always last in both directions', () => {
    expect(symbols(sortRows(ROWS, 'marketCap', 'desc'))).toEqual(['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'ADAUSDT', 'NEWUSDT']);
    expect(symbols(sortRows(ROWS, 'marketCap', 'asc'))).toEqual(['ADAUSDT', 'SOLUSDT', 'ETHUSDT', 'BTCUSDT', 'NEWUSDT']);
    expect(symbols(sortRows(ROWS, 'funding', 'desc'))).toEqual(['SOLUSDT', 'BTCUSDT', 'ETHUSDT', 'ADAUSDT', 'NEWUSDT']);
  });
  it('ratings sort by strength, the coin column by symbol, ties keep the input order', () => {
    expect(symbols(sortRows(ROWS, 'techRating', 'desc'))).toEqual(['SOLUSDT', 'ETHUSDT', 'BTCUSDT', 'ADAUSDT', 'NEWUSDT']);
    expect(symbols(sortRows(ROWS, 'coin', 'asc'))).toEqual(['ADAUSDT', 'BTCUSDT', 'ETHUSDT', 'NEWUSDT', 'SOLUSDT']);
    expect(symbols(sortRows([row('A', { lastPrice: 1 }), row('B', { lastPrice: 1 })], 'price', 'desc'))).toEqual(['A', 'B']);
  });
  it('derived columns: % from 52W high and volume / market cap', () => {
    expect(columnValue(ROWS[2], 'fromHigh52w')).toBeCloseTo(-10, 6);
    expect(columnValue(ROWS[3], 'fromHigh52w')).toBeNull();
    expect(columnValue(ROWS[0], 'volMcap')).toBeCloseTo(9e8 / 1.2e12, 12);
    expect(columnValue(ROWS[3], 'volMcap')).toBeNull();
    expect(columnValue(ROWS[2], 'absChange24h')).toBe(12);
  });
});

describe('URL state and presets (AC-SCR-02, AC-SCR-03)', () => {
  const parse = (q: string) => parseState(new URLSearchParams(q));

  it('no parameters = the "all" preset sorted by market cap; the tab alone does not change that', () => {
    expect(parse('')).toMatchObject({ preset: 'all', sort: 'marketCap', dir: 'desc', filters: {}, tab: 'overview' });
    expect(parse('tab=technicals')).toMatchObject({ preset: 'all', tab: 'technicals' });
    expect(titleKey(parse(''))).toBe('screener.preset.all');
  });

  it('every preset expands from ?preset=<id> and round-trips through the URL', () => {
    for (const id of PRESET_IDS) {
      const s = parse(id === 'all' ? '' : `preset=${id}`);
      expect(s.preset).toBe(id);
      expect({ filters: s.filters, sort: s.sort, dir: s.dir }).toEqual(PRESETS[id]);
      expect(parseState(toSearchParams(s))).toEqual(s);
    }
  });

  it('explicit sort/filters make the screen custom and round-trip', () => {
    const s = parse('sort=change7d&dir=asc&cap=gt10b&rating=BUY,STRONG_BUY&cat=meme,layer-1&ch24=gt5');
    expect(s).toMatchObject({ preset: null, sort: 'change7d', dir: 'asc', filters: { cap: 'gt10b', rating: ['BUY', 'STRONG_BUY'], cat: ['meme', 'layer-1'], ch24: 'gt5' } });
    expect(titleKey(s)).toBe('screener.custom');
    expect(parseState(toSearchParams(s))).toEqual(s);
  });

  it('?sort=marketCap&dir=desc (the link of the overview ranking table) is a custom screen', () => {
    expect(parse('sort=marketCap&dir=desc')).toMatchObject({ preset: null, sort: 'marketCap', dir: 'desc', filters: {} });
  });

  it('unknown values are ignored', () => {
    expect(parse('preset=nope&sort=bogus&cap=huge&rating=NOPE&tab=x')).toMatchObject({ preset: 'all', filters: {}, tab: 'overview' });
  });

  it('changing a filter or the sort after choosing a preset removes the preset and keeps its filters', () => {
    const preset = withPreset(parse(''), 'oversold');
    expect(preset).toMatchObject({ preset: 'oversold', filters: { rsi: 'lt30' }, sort: 'rsi', dir: 'asc' });
    const changed = customize(preset, { filters: { ...preset.filters, cap: 'gt10b' } });
    expect(changed.preset).toBeNull();
    expect(toSearchParams(changed).get('preset')).toBeNull();
    expect(parseState(toSearchParams(changed))).toMatchObject({ preset: null, filters: { rsi: 'lt30', cap: 'gt10b' }, sort: 'rsi', dir: 'asc' });
    expect(titleKey(parseState(toSearchParams(changed)))).toBe('screener.custom');
  });

  it('header click: first desc, then asc, then desc again; another column starts at desc', () => {
    let s = parse('');
    expect(nextSort(s, 'price')).toEqual({ sort: 'price', dir: 'desc' });
    s = customize(s, nextSort(s, 'price'));
    expect(nextSort(s, 'price')).toEqual({ sort: 'price', dir: 'asc' });
    s = customize(s, { sort: 'price', dir: 'asc' });
    expect(nextSort(s, 'price')).toEqual({ sort: 'price', dir: 'desc' });
    expect(nextSort(s, 'rsi')).toEqual({ sort: 'rsi', dir: 'desc' });
  });

  it('preset results on rows: large-cap, oversold, extreme-funding order', () => {
    const run = (id: keyof typeof PRESETS) => symbols(sortRows(filterRows(ROWS, PRESETS[id].filters), PRESETS[id].sort, PRESETS[id].dir));
    expect(run('large-cap')).toEqual(['BTCUSDT', 'ETHUSDT', 'SOLUSDT']);
    expect(run('oversold')).toEqual(['ADAUSDT']);
    expect(run('overbought')).toEqual(['SOLUSDT']);
    expect(run('extreme-funding')).toEqual(['ADAUSDT', 'SOLUSDT']); // sorted by |funding| desc (−0.09 % before +0.06 %)
    expect(run('top-movers')).toEqual(['ADAUSDT', 'NEWUSDT', 'ETHUSDT', 'BTCUSDT', 'SOLUSDT']);
    expect(run('most-expensive')[0]).toBe('BTCUSDT');
  });

  it('tab columns follow AC-SCR-01', () => {
    expect(TAB_COLUMNS.overview).toEqual(['coin', 'price', 'change24h', 'change7d', 'marketCap', 'volume24h', 'funding', 'rsi', 'techRating', 'category']);
    expect(TAB_COLUMNS.derivatives).toEqual(['coin', 'funding', 'openInterest', 'liquidations']);
  });
});

describe('live overlay', () => {
  it('replaces price, 24h change and volume by the ticker values and keeps unchanged rows by identity', async () => {
    const { overlayLive } = await import('./live');
    const rows = [row('BTCUSDT', { lastPrice: 1, change24hPct: 0, quoteVolume: 5 }), row('ETHUSDT', { lastPrice: 2, change24hPct: 1, quoteVolume: 6 })];
    const tickers = [{ symbol: 'ETHUSDT', lastPrice: 3, priceChangePercent: 4, quoteVolume: 7 }, { symbol: 'BTCUSDT', lastPrice: 1, priceChangePercent: 0, quoteVolume: 5 }] as never[];
    const out = overlayLive(rows, tickers);
    expect(out[0]).toBe(rows[0]);
    expect(out[1]).toMatchObject({ lastPrice: 3, change24hPct: 4, quoteVolume: 7, symbol: 'ETHUSDT' });
    expect(overlayLive(rows, undefined)).toBe(rows);
  });
});

describe('low-liquidity toggle (AC-SCR-01, 7c)', () => {
  it('flags pairs below 100,000 USDT of 24h quote volume', () => {
    expect(LOW_LIQUIDITY_USDT).toBe(100_000);
    expect(isLowLiquidity(row('XUSDT', { quoteVolume: 99_999 }))).toBe(true);
    expect(isLowLiquidity(row('XUSDT', { quoteVolume: 100_000 }))).toBe(false);
  });

  it('keeps `liquidity=all` in the URL state without leaving a preset', () => {
    const p = new URLSearchParams('preset=oversold&liquidity=all');
    const state = parseState(p);
    expect(state.liquidity).toBe(true);
    expect(state.preset).toBe('oversold');
    expect(toSearchParams(state).toString()).toBe('liquidity=all&preset=oversold');
    expect(toSearchParams(withPreset(state, 'overbought')).get('liquidity')).toBe('all');
    expect(parseState(new URLSearchParams()).liquidity).toBe(false);
    expect(toSearchParams(parseState(new URLSearchParams('liquidity=all'))).toString()).toBe('liquidity=all');
  });
});
