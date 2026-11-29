import { AwesomeOscillator, CCI, EMA, MACD, RSI, SMA, Stochastic, WilliamsR } from 'technicalindicators';
import { awesomeOscillator, cci, ema, emaSeries, macd, momentum, rsi, sma, smaSeries, stochastic, williamsR } from './indicators';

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

describe('oscillators of Phase 7c vs technicalindicators (the library rounds to 2 decimals)', () => {
  const high = closes.map((c, i) => c + 1 + ((i * 31) % 7) / 5);
  const low = closes.map((c, i) => c - 1 - ((i * 17) % 5) / 5);
  const half = 0.005 + 1e-9;
  const views = [365, 120, 60];

  it('smaSeries', () => {
    const mine = smaSeries(closes, 5);
    const ref = SMA.calculate({ period: 5, values: closes });
    expect(mine).toHaveLength(ref.length);
    mine.slice(-3).forEach((v, i) => expect(v).toBeCloseTo(ref.slice(-3)[i], 8));
  });

  it.each(views)('Stochastic %K(14,3,3) / %D(3) with %K smoothed by SMA(3) (%i candles)', (n) => {
    const h = high.slice(0, n), l = low.slice(0, n), c = closes.slice(0, n);
    const raw = Stochastic.calculate({ high: h, low: l, close: c, period: 14, signalPeriod: 3 }).map((x) => x.k);
    const slowK = SMA.calculate({ period: 3, values: raw });
    const slowD = SMA.calculate({ period: 3, values: slowK });
    const mine = stochastic(h, l, c, 14, 3, 3)!;
    expect(Math.abs(mine.k - last(slowK))).toBeLessThanOrEqual(0.02);
    expect(Math.abs(mine.d - last(slowD))).toBeLessThanOrEqual(0.02);
  });

  it.each(views)('CCI(20) latest and previous (%i candles)', (n) => {
    const ref = CCI.calculate({ high: high.slice(0, n), low: low.slice(0, n), close: closes.slice(0, n), period: 20 });
    const mine = cci(high.slice(0, n), low.slice(0, n), closes.slice(0, n), 20)!;
    expect(Math.abs(mine.value - last(ref))).toBeLessThanOrEqual(half);
    expect(Math.abs(mine.previous! - ref[ref.length - 2])).toBeLessThanOrEqual(half);
  });

  it.each(views)('Williams %R(14) latest and previous (%i candles)', (n) => {
    const ref = WilliamsR.calculate({ high: high.slice(0, n), low: low.slice(0, n), close: closes.slice(0, n), period: 14 });
    const mine = williamsR(high.slice(0, n), low.slice(0, n), closes.slice(0, n), 14)!;
    expect(Math.abs(mine.value - last(ref))).toBeLessThanOrEqual(half);
    expect(Math.abs(mine.previous! - ref[ref.length - 2])).toBeLessThanOrEqual(half);
  });

  it.each(views)('Awesome Oscillator(5,34) latest and previous (%i candles)', (n) => {
    const ref = AwesomeOscillator.calculate({ high: high.slice(0, n), low: low.slice(0, n), fastPeriod: 5, slowPeriod: 34 });
    const mine = awesomeOscillator(high.slice(0, n), low.slice(0, n), 5, 34)!;
    expect(Math.abs(mine.value - last(ref))).toBeLessThanOrEqual(half);
    expect(Math.abs(mine.previous! - ref[ref.length - 2])).toBeLessThanOrEqual(half);
  });

  it('not enough candles → null', () => {
    expect(stochastic([1, 2], [1, 2], [1, 2])).toBeNull();
    expect(cci([1], [1], [1])).toBeNull();
    expect(williamsR([1], [1], [1])).toBeNull();
    expect(awesomeOscillator(high.slice(0, 33), low.slice(0, 33))).toBeNull();
  });
});
