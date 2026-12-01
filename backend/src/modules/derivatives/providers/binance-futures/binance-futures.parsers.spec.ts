import { parseForceOrder, parseFundingHistory, parseFuturesTickers, parseLongShortRatio, parseOpenInterest, parsePremiumIndex } from './binance-futures.parsers';

describe('Binance Futures parsers', () => {
  it('premiumIndex: strings → numbers, invalid rows dropped, non-array rejected', () => {
    expect(parsePremiumIndex([{ symbol: 'BTCUSDT', markPrice: '67234.5', lastFundingRate: '0.00010000' }, { symbol: 'X', markPrice: 'n/a', lastFundingRate: '0.1' }, { markPrice: '1', lastFundingRate: '1' }])).toEqual([
      { symbol: 'BTCUSDT', markPrice: 67234.5, fundingRate: 0.0001, nextFundingTime: null },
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

describe('history parsers (Phase 7c)', () => {
  const D1 = Date.UTC(2026, 10, 28, 0);
  const D2 = Date.UTC(2026, 10, 29, 0);

  it('open interest: USD per UTC day ascending, the last row of a day wins, bad rows dropped', () => {
    const { parseOpenInterestHist } = jest.requireActual('./binance-futures.parsers');
    expect(
      parseOpenInterestHist([
        { sumOpenInterestValue: '300', timestamp: D2 },
        { sumOpenInterestValue: '100', timestamp: D1 },
        { sumOpenInterestValue: '120', timestamp: D1 + 3_600_000 },
        { sumOpenInterestValue: 'x', timestamp: D2 },
      ]),
    ).toEqual([{ day: '2026-11-28', value: 120 }, { day: '2026-11-29', value: 300 }]);
  });

  it('funding: mean of the settlements of each UTC day', () => {
    const { parseFundingHistory } = jest.requireActual('./binance-futures.parsers');
    const out = parseFundingHistory([
      { fundingRate: '0.0001', fundingTime: D1 },
      { fundingRate: '0.0003', fundingTime: D1 + 8 * 3_600_000 },
      { fundingRate: '-0.0002', fundingTime: D2 },
    ]);
    expect(out[0]).toMatchObject({ day: '2026-11-28' });
    expect(out[0].value).toBeCloseTo(0.0002, 12);
    expect(out[1]).toEqual({ day: '2026-11-29', value: -0.0002 });
  });

  it('long/short ratio per day; premium index keeps nextFundingTime', () => {
    const { parseLongShortHistory, parsePremiumIndex } = jest.requireActual('./binance-futures.parsers');
    expect(parseLongShortHistory([{ longShortRatio: '1.84', timestamp: D1 }, { longShortRatio: '0', timestamp: D2 }])).toEqual([{ day: '2026-11-28', value: 1.84 }]);
    expect(parsePremiumIndex([{ symbol: 'BTCUSDT', markPrice: '1', lastFundingRate: '0.0001', nextFundingTime: 123 }])).toEqual([{ symbol: 'BTCUSDT', markPrice: 1, fundingRate: 0.0001, nextFundingTime: 123 }]);
  });

  describe('funding history by start time', () => {
    const H = 3_600_000;
    const DAY = 24 * H;
    const T0 = Date.UTC(2026, 10, 20); // 00:00 UTC of the oldest day
    // `perDay` settlements per day for `nDays` days from T0; the rate of settlement k of day d is 0.0001·(d+1) + 0.00001·k.
    const series = (perDay: number, nDays: number, from = T0) =>
      Array.from({ length: perDay * nDays }, (_, i) => {
        const d = Math.floor(i / perDay);
        const k = i % perDay;
        return { fundingTime: from + d * DAY + k * (DAY / perDay), fundingRate: String(0.0001 * (d + 1) + 0.00001 * k) };
      });
    const mean = (perDay: number, d: number) => 0.0001 * (d + 1) + (0.00001 * ((perDay - 1) * perDay)) / 2 / perDay;

    it.each([3, 6, 24])('%i settlements per day → correct daily averages', (perDay) => {
      const out = parseFundingHistory(series(perDay, 5), { windowStartMs: T0 });
      expect(out.map((p) => p.day)).toEqual(['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24']);
      out.forEach((p, d) => expect(p.value).toBeCloseTo(mean(perDay, d), 10));
    });

    it('a window that starts after the first settlement of the oldest day never writes that day', () => {
      const rows = series(24, 3, T0 + 5 * H); // starts at 05:00 of day 1
      const out = parseFundingHistory(rows, { windowStartMs: T0 + 5 * H });
      expect(out[0].day).toBe('2026-11-21'); // 20 Nov is partial → dropped (a stored full day is never overwritten by it)
    });

    it('a full response (cut at the limit) drops its last, possibly partial day', () => {
      const rows = series(6, 4);
      const out = parseFundingHistory(rows, { windowStartMs: T0, limit: rows.length });
      expect(out.map((p) => p.day)).toEqual(['2026-11-20', '2026-11-21', '2026-11-22']);
    });

    it('the provider asks by startTime with limit 1000 (not by a row count)', async () => {
      const { BinanceFuturesProvider } = jest.requireActual('./binance-futures.provider');
      const spy = jest.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, status: 200, json: async () => [] } as unknown as Response);
      try {
        await new BinanceFuturesProvider('https://f.example', 'wss://f.example').getFundingHistory('ETHUSDT', 3);
        const url = new URL(String(spy.mock.calls[0][0]));
        const start = Math.floor(Date.now() / DAY) * DAY - 2 * DAY;
        expect(url.pathname).toBe('/fapi/v1/fundingRate');
        expect(Number(url.searchParams.get('startTime'))).toBe(start);
        expect(url.searchParams.get('limit')).toBe('1000');
      } finally {
        spy.mockRestore();
      }
    });
  });
});
