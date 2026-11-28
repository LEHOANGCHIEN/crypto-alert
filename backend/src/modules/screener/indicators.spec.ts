import { EMA, MACD, RSI, SMA } from 'technicalindicators';
import { ema, emaSeries, macd, momentum, rsi, sma } from './indicators';

/** Deterministic 365-close series with trend, waves and noise (no randomness). */
function series(n = 365): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(100 + 0.15 * i + 8 * Math.sin(i / 11) + 3 * Math.sin(i / 3.3) + ((i * 7919) % 13) / 10);
  return out;
}
const closes = series();
const last = <T>(xs: T[]): T => xs[xs.length - 1];

describe('indicators vs the independent technicalindicators library', () => {
  it.each([10, 20, 50, 200])('SMA(%i)', (n) => {
    expect(sma(closes, n)!).toBeCloseTo(last(SMA.calculate({ period: n, values: closes })), 8);
  });

  it.each([10, 20, 50, 100, 200])('EMA(%i) (SMA-seeded, Pine ta.ema)', (n) => {
    expect(ema(closes, n)!).toBeCloseTo(last(EMA.calculate({ period: n, values: closes })), 6);
  });

  it('RSI(14) Wilder', () => {
    // the library rounds its RSI to 2 decimals: compare within half of that
    const part = closes.slice(0, 80);
    for (const v of [closes, part]) expect(Math.abs(rsi(v, 14)! - last(RSI.calculate({ period: 14, values: v })))).toBeLessThanOrEqual(0.005 + 1e-9);
  });

  it('MACD(12,26,9): line and signal', () => {
    const ref = last(MACD.calculate({ values: closes, fastPeriod: 12, slowPeriod: 26, signalPeriod: 9, SimpleMAOscillator: false, SimpleMASignal: false }));
    const mine = macd(closes)!;
    expect(mine.macd).toBeCloseTo(ref.MACD!, 6);
    expect(mine.signal).toBeCloseTo(ref.signal!, 6);
  });
});

describe('indicator edge cases', () => {
  it('not enough data → null', () => {
    expect(sma([1, 2, 3], 10)).toBeNull();
    expect(ema([1, 2, 3], 10)).toBeNull();
    expect(emaSeries([1, 2], 3)).toEqual([]);
    expect(rsi(Array(14).fill(1), 14)).toBeNull(); // needs 15 closes
    expect(macd(Array.from({ length: 33 }, (_, i) => i))).toBeNull(); // needs 34
    expect(macd(Array.from({ length: 34 }, (_, i) => i))).not.toBeNull();
    expect(momentum(Array(10).fill(1), 10)).toBeNull();
  });

  it('RSI: only gains → 100, only losses → 0', () => {
    expect(rsi(Array.from({ length: 30 }, (_, i) => i), 14)).toBe(100);
    expect(rsi(Array.from({ length: 30 }, (_, i) => 100 - i), 14)).toBe(0);
  });

  it('momentum = close − close[10]', () => {
    expect(momentum(Array.from({ length: 12 }, (_, i) => i * 2), 10)).toBe(20);
  });
});
