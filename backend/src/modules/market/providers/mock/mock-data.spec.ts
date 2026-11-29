import { alignOpen } from '../../intervals';
import { generateCandles } from './mock-data';
import { rsi } from '../../../screener/indicators';

const DAY = 86_400_000;
const daily = (symbol: string, now: number, price = 100) => generateCandles(symbol, '1d', price, 365, Math.floor(now / DAY) * DAY, now);

describe('mock 1d candles', () => {
  it('do not depend on the calendar day: the same closes on any day (screener values are deterministic)', () => {
    const a = daily('BTCUSDT', Date.UTC(2026, 10, 29, 10)).map((c) => c.close);
    const b = daily('BTCUSDT', Date.UTC(2027, 2, 3, 23)).map((c) => c.close);
    expect(a).toHaveLength(365);
    expect(b).toEqual(a);
  });

  it('ADAUSDT is oversold and SOLUSDT overbought; BTCUSDT and ETHUSDT have ≥ 200 candles', () => {
    const now = Date.UTC(2026, 10, 29, 10);
    expect(rsi(daily('ADAUSDT', now, 0.4521).map((c) => c.close))!).toBeLessThan(30);
    expect(rsi(daily('SOLUSDT', now, 142.35).map((c) => c.close))!).toBeGreaterThan(70);
    for (const s of ['BTCUSDT', 'ETHUSDT']) expect(daily(s, now).length).toBeGreaterThanOrEqual(200);
  });

  it('the last candle is the open candle at the pair price', () => {
    const c = daily('ETHUSDT', Date.UTC(2026, 10, 29, 10), 3510.25);
    expect(c[c.length - 1]).toMatchObject({ close: 3510.25, isClosed: false });
  });
});

describe('mock 1w candles', () => {
  const weekly = (symbol: string, now: number, price = 100) => generateCandles(symbol, '1w', price, 1000, alignOpen('1w', now), now);

  it('open on Mondays, end with the open candle at the pair price', () => {
    const now = Date.UTC(2026, 10, 25, 13);
    const c = weekly('BTCUSDT', now, 67000.5);
    expect(c).toHaveLength(1000);
    for (const k of c.slice(-5)) expect(new Date(k.openTime).getUTCDay()).toBe(1);
    expect(c[c.length - 1]).toMatchObject({ close: 67000.5, isClosed: false });
    expect(c[c.length - 2].isClosed).toBe(true);
  });

  it('do not depend on the calendar week (same closes on any day, like 1d)', () => {
    const a = weekly('ETHUSDT', Date.UTC(2026, 10, 25, 13)).map((c) => c.close);
    const b = weekly('ETHUSDT', Date.UTC(2027, 2, 3, 23)).map((c) => c.close);
    expect(b).toEqual(a);
  });
});
