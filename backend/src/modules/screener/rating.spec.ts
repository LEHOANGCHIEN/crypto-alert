import { AwesomeOscillator, CCI, EMA, MACD, RSI, SMA, Stochastic, WilliamsR } from 'technicalindicators';
import { analyze, ratingLabel, technicalRating, type Candle1d } from './rating';

const toCandles = (closes: number[]): Candle1d[] => closes.map((c) => ({ close: c, high: c * 1.01, low: c * 0.99 }));
const last = <T>(xs: T[]): T => xs[xs.length - 1];

/** SPEC §4.2 computed independently with the oracle library (7 oscillators since Phase 7c). */
function oracle(closes: number[]) {
  const candles = toCandles(closes);
  const high = candles.map((c) => c.high);
  const low = candles.map((c) => c.low);
  const price = last(closes);
  const ma: number[] = [];
  for (const n of [10, 20, 30, 50, 100, 200]) {
    if (closes.length >= n) {
      ma.push(Math.sign(price - last(SMA.calculate({ period: n, values: closes }))));
      ma.push(Math.sign(price - last(EMA.calculate({ period: n, values: closes }))));
    }
  }
  const rsi = last(RSI.calculate({ period: 14, values: closes }));
  const m = last(MACD.calculate({ values: closes, fastPeriod: 12, slowPeriod: 26, signalPeriod: 9, SimpleMAOscillator: false, SimpleMASignal: false }));
  const osc: number[] = [rsi < 30 ? 1 : rsi > 70 ? -1 : 0, Math.sign(m.MACD! - m.signal!), Math.sign(price - closes[closes.length - 11])];
  // Stochastic %K(14,3,3), %D(3): the library gives raw %K(14) and its SMA(3); the slow %K is SMA(3) of the raw %K.
  const raw = Stochastic.calculate({ high, low, close: closes, period: 14, signalPeriod: 3 }).map((x) => x.k);
  const slowK = SMA.calculate({ period: 3, values: raw });
  const slowD = SMA.calculate({ period: 3, values: slowK });
  const k = last(slowK);
  const d = last(slowD);
  osc.push(k < 20 && k > d ? 1 : k > 80 && k < d ? -1 : 0);
  const cci = CCI.calculate({ high, low, close: closes, period: 20 });
  osc.push(last(cci) < -100 && last(cci) > cci[cci.length - 2] ? 1 : last(cci) > 100 && last(cci) < cci[cci.length - 2] ? -1 : 0);
  const wr = WilliamsR.calculate({ high, low, close: closes, period: 14 });
  osc.push(last(wr) < -80 && last(wr) > wr[wr.length - 2] ? 1 : last(wr) > -20 && last(wr) < wr[wr.length - 2] ? -1 : 0);
  const ao = AwesomeOscillator.calculate({ high, low, fastPeriod: 5, slowPeriod: 34 });
  osc.push(last(ao) > 0 && last(ao) > ao[ao.length - 2] ? 1 : last(ao) < 0 && last(ao) < ao[ao.length - 2] ? -1 : 0);
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  return { maScore: mean(ma), oscScore: mean(osc), overall: (mean(ma) + mean(osc)) / 2, ma, osc };
}

describe('ratingLabel thresholds (SPEC §4.2)', () => {
  it.each([
    [-1, 'STRONG_SELL'], [-0.5, 'STRONG_SELL'], [-0.4999, 'SELL'], [-0.1, 'SELL'], [-0.0999, 'NEUTRAL'], [0, 'NEUTRAL'],
    [0.0999, 'NEUTRAL'], [0.1, 'BUY'], [0.4999, 'BUY'], [0.5, 'STRONG_BUY'], [1, 'STRONG_BUY'],
  ])('%f → %s', (s, label) => expect(ratingLabel(s)).toBe(label));
});

describe('technicalRating', () => {
  const wavy = Array.from({ length: 365 }, (_, i) => 100 + 0.15 * i + 8 * Math.sin(i / 11) + 3 * Math.sin(i / 3.3) + ((i * 7919) % 13) / 10);

  it('matches the SPEC rules computed independently (365 candles)', () => {
    const r = technicalRating(toCandles(wavy));
    const o = oracle(wavy);
    expect(r.maScore).toBeCloseTo(o.maScore, 10);
    expect(r.oscScore).toBeCloseTo(o.oscScore, 10);
    expect(r.rating).toBe(ratingLabel(o.overall));
    expect(r.maRating).toBe(ratingLabel(o.maScore));
    expect(r.oscRating).toBe(ratingLabel(o.oscScore));
    expect(r.sma50!).toBeCloseTo(last(SMA.calculate({ period: 50, values: wavy })), 8);
    expect(r.sma200!).toBeCloseTo(last(SMA.calculate({ period: 200, values: wavy })), 8);
    expect(Math.abs(r.rsi14! - last(RSI.calculate({ period: 14, values: wavy })))).toBeLessThanOrEqual(0.005 + 1e-9); // the library rounds to 2 decimals
  });

  it('every prefix length ≥ 50 follows the same rules (MAs without enough candles are skipped)', () => {
    for (const n of [50, 60, 99, 100, 150, 199, 200, 250]) {
      const part = wavy.slice(0, n);
      const r = technicalRating(toCandles(part));
      const o = oracle(part);
      expect(r.maScore).toBeCloseTo(o.maScore, 10);
      expect(r.oscScore).toBeCloseTo(o.oscScore, 10);
      expect(r.rating).toBe(ratingLabel(o.overall));
    }
  });

  it('a long fall is a sell, a long rise is a buy; RSI extremes', () => {
    const down = technicalRating(toCandles(Array.from({ length: 120 }, (_, i) => 200 - i)));
    expect(down.rsi14).toBe(0);
    expect(['SELL', 'STRONG_SELL']).toContain(down.rating);
    const up = technicalRating(toCandles(Array.from({ length: 120 }, (_, i) => 100 + i)));
    expect(up.rsi14).toBe(100);
    expect(['BUY', 'STRONG_BUY']).toContain(up.maRating);
  });

  it('fewer than 50 candles → all ratings null (values that exist are still reported)', () => {
    const r = technicalRating(toCandles(wavy.slice(0, 49)));
    expect(r).toMatchObject({ rating: null, maRating: null, oscRating: null, maScore: null, oscScore: null, sma50: null, sma200: null });
    expect(r.rsi14).not.toBeNull();
    expect(r.high52w).not.toBeNull();
    expect(technicalRating([])).toMatchObject({ rating: null, high52w: null, rsi14: null });
  });

  it('analyze: 12 MA + 7 oscillator rows, counts add up, summary counts = MA + oscillator counts, group scores = mean of signals', () => {
    const a = analyze(toCandles(wavy));
    const o = oracle(wavy);
    expect(a.movingAverages.items).toHaveLength(12);
    expect(a.oscillators.items.map((i) => i.name)).toEqual(['RSI', 'MACD', 'Momentum', 'Stochastic %K', 'CCI', 'Williams %R', 'Awesome Oscillator']);
    const count = (xs: number[], v: number) => xs.filter((x) => x === v).length;
    expect(a.oscillators).toMatchObject({ buy: count(o.osc, 1), neutral: count(o.osc, 0), sell: count(o.osc, -1) });
    expect(a.movingAverages).toMatchObject({ buy: count(o.ma, 1), neutral: count(o.ma, 0), sell: count(o.ma, -1) });
    expect(a.summary.buy).toBe(a.movingAverages.buy + a.oscillators.buy);
    expect(a.summary.sell).toBe(a.movingAverages.sell + a.oscillators.sell);
    expect(a.summary.neutral).toBe(a.movingAverages.neutral + a.oscillators.neutral);
    expect(a.oscillators.score).toBeCloseTo(o.oscScore, 10);
    expect(a.summary.score).toBeCloseTo(o.overall, 10);
    expect(a.oscillators.items.every((i) => i.value !== null && i.action !== null)).toBe(true);
  });

  it('analyze: an oscillator without enough candles is skipped (AO needs 34), 52 candles still rate', () => {
    const a = analyze(toCandles(wavy.slice(0, 52)));
    expect(a.oscillators.items.find((i) => i.name === 'Awesome Oscillator')!.value).not.toBeNull();
    const short = analyze(toCandles(wavy.slice(0, 30)));
    expect(short.oscillators.items.find((i) => i.name === 'Awesome Oscillator')).toMatchObject({ value: null, action: null });
    expect(short.oscillators.rating).toBeNull(); // < 50 candles: no ratings
  });

  it('52-week high/low use the last 365 daily candles only', () => {
    const many = Array.from({ length: 400 }, (_, i) => ({ close: 10, high: i < 30 ? 1000 : 20, low: i < 30 ? 0.1 : 5 }));
    expect(technicalRating(many)).toMatchObject({ high52w: 20, low52w: 5 });
  });

  it('52-week high/low come from the candle highs/lows', () => {
    const r = technicalRating([{ close: 5, high: 9, low: 1 }, { close: 6, high: 7, low: 2 }]);
    expect(r).toMatchObject({ high52w: 9, low52w: 1 });
  });
});
