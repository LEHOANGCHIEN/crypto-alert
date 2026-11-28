import { parseForceOrder, parseFuturesTickers, parseLongShortRatio, parseOpenInterest, parsePremiumIndex } from './binance-futures.parsers';

describe('Binance Futures parsers', () => {
  it('premiumIndex: strings → numbers, invalid rows dropped, non-array rejected', () => {
    expect(parsePremiumIndex([{ symbol: 'BTCUSDT', markPrice: '67234.5', lastFundingRate: '0.00010000' }, { symbol: 'X', markPrice: 'n/a', lastFundingRate: '0.1' }, { markPrice: '1', lastFundingRate: '1' }])).toEqual([
      { symbol: 'BTCUSDT', markPrice: 67234.5, fundingRate: 0.0001 },
    ]);
    expect(() => parsePremiumIndex({})).toThrow('INVALID_RESPONSE');
  });

  it('24hr tickers keep symbol and quote volume', () => {
    expect(parseFuturesTickers([{ symbol: 'ETHUSDT', quoteVolume: '9000000000.5' }, { symbol: 'Z', quoteVolume: 'x' }])).toEqual([{ symbol: 'ETHUSDT', quoteVolume: 9000000000.5 }]);
  });

  it('open interest and long/short ratio', () => {
    expect(parseOpenInterest({ openInterest: '10659.509', symbol: 'BTCUSDT' })).toBe(10659.509);
    expect(() => parseOpenInterest({})).toThrow('INVALID_RESPONSE');
    expect(() => parseOpenInterest(null)).toThrow('INVALID_RESPONSE');
    expect(parseLongShortRatio([{ longShortRatio: '1.8400' }])).toBe(1.84);
    expect(parseLongShortRatio([])).toBeNull();
    expect(parseLongShortRatio([{ longShortRatio: 'x' }])).toBeNull();
  });

  it('force order: USD = average price × filled quantity; SELL/BUY kept; garbage → null', () => {
    const msg = { e: 'forceOrder', E: 1_700_000_000_000, o: { s: 'BTCUSDT', S: 'SELL', q: '0.014', p: '9910', ap: '9900', z: '0.010', T: 1_700_000_000_123 } };
    expect(parseForceOrder(msg)).toEqual({ symbol: 'BTCUSDT', side: 'SELL', usd: 9900 * 0.01, at: 1_700_000_000_123 });
    expect(parseForceOrder({ e: 'forceOrder', o: { s: 'ETHUSDT', S: 'BUY', q: '2', p: '3500', ap: '0', z: '0', T: 5 } })).toEqual({ symbol: 'ETHUSDT', side: 'BUY', usd: 7000, at: 5 });
    expect(parseForceOrder({ e: 'aggTrade' })).toBeNull();
    expect(parseForceOrder({ e: 'forceOrder', o: { s: 'X', S: 'HOLD', q: '1', p: '1' } })).toBeNull();
    expect(parseForceOrder(null)).toBeNull();
  });
});
