import type { Candle } from '../market/market.types';
import { computeSeasonals } from './seasonals';

const DAY = 86_400_000;
const c = (iso: string, open: number, close: number): Candle => ({ openTime: Date.parse(iso), closeTime: Date.parse(iso) + DAY - 1, open, high: Math.max(open, close), low: Math.min(open, close), close, volume: 1, quoteVolume: 1, isClosed: true });

describe('computeSeasonals (UTC months, last close / previous month last close − 1)', () => {
  const candles = [
    c('2025-11-10T00:00:00Z', 100, 101), // first month listed: base = its first open (100)
    c('2025-11-30T00:00:00Z', 105, 110), // Nov 2025 close 110 → +10 %
    c('2025-12-15T00:00:00Z', 110, 120),
    c('2025-12-31T00:00:00Z', 120, 99), // Dec close 99 → 99/110 − 1 = −10 %
    c('2026-01-31T00:00:00Z', 99, 108.9), // Jan close 108.9 → +10 %
    c('2026-03-31T00:00:00Z', 108.9, 120), // Feb missing: Mar has no previous month → null
    c('2026-11-02T00:00:00Z', 120, 132), // Nov 2026 partial, previous month (Oct) missing → null
  ];
  const now = Date.parse('2026-11-02T12:00:00Z');
  const s = computeSeasonals(candles, now);

  it('newest year first; only years with a value; values in %', () => {
    expect(s.years.map((y) => y.year)).toEqual([2026, 2025]);
    expect(s.years[1].months[10]).toBeCloseTo(10, 6);
    expect(s.years[1].months[11]).toBeCloseTo(-10, 6);
    expect(s.years[0].months[0]).toBeCloseTo(10, 6);
    expect(s.years[0].months[1]).toBeNull(); // no data
    expect(s.years[0].months[2]).toBeNull(); // gap before it
    expect(s.years[0].months[11]).toBeNull(); // future
  });

  it('marks the month in progress as partial only when it has a value, and leaves it out of the statistics', () => {
    expect(s.years[0].partialMonth).toBeNull(); // Nov 2026 has no previous month here → null value → not flagged
    const withPrev = computeSeasonals([...candles, c('2026-10-31T00:00:00Z', 120, 120)], now);
    expect(withPrev.years[0].partialMonth).toBe(10);
    expect(withPrev.years[0].months[10]).toBeCloseTo(10, 6); // 132 / 120 − 1
    expect(withPrev.average[10]).toBeCloseTo(10, 6); // only Nov 2025 counts
    expect(withPrev.positiveShare[10]).toBe(100);
  });

  it('average and positive-month share per month over complete years', () => {
    expect(s.average[11]).toBeCloseTo(-10, 6);
    expect(s.positiveShare[11]).toBe(0);
    expect(s.positiveShare[0]).toBe(100);
    expect(s.average[5]).toBeNull();
  });

  it('keeps at most 5 years including the current one', () => {
    const many = Array.from({ length: 8 }, (_, i) => [c(`${2018 + i}-12-31T00:00:00Z`, 100, 100 + i), c(`${2018 + i}-11-30T00:00:00Z`, 100, 100)]).flat().sort((a, b) => a.openTime - b.openTime);
    const out = computeSeasonals(many, Date.parse('2025-12-31T12:00:00Z'));
    expect(out.years.map((y) => y.year)).toEqual([2025, 2024, 2023, 2022, 2021]);
  });
});
