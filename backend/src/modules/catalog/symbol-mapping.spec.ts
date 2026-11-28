import { mapSymbols } from './symbol-mapping';

const coins = [
  { id: 'bitcoin', symbol: 'btc', rank: 1 },
  { id: 'wrapped-bitcoin-fake', symbol: 'BTC', rank: 40 },
  { id: 'uniswap', symbol: 'uni', rank: 30 },
  { id: 'unicorn-fake', symbol: 'uni', rank: null },
  { id: 'new-coin', symbol: 'new', rank: 400 },
  { id: 'other-new', symbol: 'new', rank: 120 },
];
const pairs = [
  { symbol: 'BTCUSDT', baseAsset: 'BTC' },
  { symbol: 'UNIUSDT', baseAsset: 'UNI' },
  { symbol: 'NEWUSDT', baseAsset: 'NEW' },
  { symbol: 'NOPEUSDT', baseAsset: 'NOPE' },
];

describe('symbol mapping (Binance base asset → CoinGecko coin)', () => {
  it('same symbol, case-insensitive: the lowest market_cap_rank wins; a coin without rank is last', () => {
    const m = mapSymbols(coins, pairs, {});
    expect(m.get('BTCUSDT')).toBe('bitcoin');
    expect(m.get('UNIUSDT')).toBe('uniswap');
    expect(m.get('NEWUSDT')).toBe('other-new');
  });

  it('an override wins over the rank rule', () => {
    const m = mapSymbols(coins, pairs, { NEW: 'new-coin' });
    expect(m.get('NEWUSDT')).toBe('new-coin');
  });

  it('an override pointing to an unknown coin id falls back to the rank rule', () => {
    expect(mapSymbols(coins, pairs, { NEW: 'gone' }).get('NEWUSDT')).toBe('other-new');
  });

  it('pairs without a CoinGecko coin are not mapped (null market fields in the UI)', () => {
    expect(mapSymbols(coins, pairs, {}).has('NOPEUSDT')).toBe(false);
  });

  it('a coin belongs to at most one pair', () => {
    const m = mapSymbols(coins, [{ symbol: 'BTCUSDT', baseAsset: 'BTC' }, { symbol: 'BTCXUSDT', baseAsset: 'btc' }], {});
    expect([...m.values()].filter((v) => v === 'bitcoin')).toHaveLength(1);
    expect(m.get('BTCUSDT')).toBe('bitcoin');
  });
});
