import { describe, expect, it } from 'vitest';
import { hasFilters, parseFilters, toParams } from './filters';

describe('news filters in the URL', () => {
  it('round trip in a fixed order', () => {
    const f = { q: 'ETF & quỹ', coin: 'BTCUSDT', sentiment: 'negative', source: 'decrypt' } as const;
    expect(parseFilters(toParams(f))).toEqual(f);
    expect([...toParams(f).keys()]).toEqual(['coin', 'sentiment', 'source', 'q']);
    expect(hasFilters(f)).toBe(true);
  });
  it('lower-case coin is accepted; malformed values are ignored', () => {
    expect(parseFilters(new URLSearchParams('coin=btcusdt'))).toEqual({ coin: 'BTCUSDT' });
    expect(parseFilters(new URLSearchParams(`coin=BTC-USDT&sentiment=bullish&source=<b>&q=%20a%20&x=1`))).toEqual({});
    expect(parseFilters(new URLSearchParams({ q: 'a'.repeat(201) }))).toEqual({});
    expect(hasFilters({})).toBe(false);
  });
});
