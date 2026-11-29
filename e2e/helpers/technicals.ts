import { AwesomeOscillator, CCI, EMA, MACD, RSI, SMA, Stochastic, WilliamsR } from 'technicalindicators';

export type Kline = { high: number; low: number; close: number };
export type OracleItem = { name: string; params: string; value: number; signal: 1 | 0 | -1 };

const last = <T>(xs: T[]): T => xs[xs.length - 1];
const prev = <T>(xs: T[]): T => xs[xs.length - 2];
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
export const label = (s: number) => (s <= -0.5 ? 'STRONG_SELL' : s <= -0.1 ? 'SELL' : s < 0.1 ? 'NEUTRAL' : s < 0.5 ? 'BUY' : 'STRONG_BUY');
const sign = (x: number): 1 | 0 | -1 => (x > 0 ? 1 : x < 0 ? -1 : 0);

/**
 * SPEC §4.2 computed independently with `technicalindicators` (not the app code): 12 moving averages and 7 oscillators.
 * Stochastic %K(14,3,3): the library's raw %K(14) smoothed with SMA(3); %D(3) = SMA(3) of that.
 * Only for series with ≥ 50 candles (the app shows no rating below that).
 */
export function oracleTechnicals(klines: Kline[]) {
  const close = klines.map((k) => k.close);
  const high = klines.map((k) => k.high);
  const low = klines.map((k) => k.low);
  const price = last(close);

  const ma: OracleItem[] = [];
  for (const n of [10, 20, 30, 50, 100, 200]) {
    if (close.length < n) continue;
    for (const [name, v] of [['SMA', last(SMA.calculate({ period: n, values: close }))], ['EMA', last(EMA.calculate({ period: n, values: close }))]] as const) {
      ma.push({ name, params: String(n), value: v, signal: sign(price - v) });
    }
  }

  const osc: OracleItem[] = [];
  const rsi = last(RSI.calculate({ period: 14, values: close }));
  osc.push({ name: 'RSI', params: '14', value: rsi, signal: rsi < 30 ? 1 : rsi > 70 ? -1 : 0 });
  const m = last(MACD.calculate({ values: close, fastPeriod: 12, slowPeriod: 26, signalPeriod: 9, SimpleMAOscillator: false, SimpleMASignal: false }));
  osc.push({ name: 'MACD', params: '12, 26, 9', value: m.MACD!, signal: sign(m.MACD! - m.signal!) });
  const mom = price - close[close.length - 11];
  osc.push({ name: 'Momentum', params: '10', value: mom, signal: sign(mom) });
  const rawK = Stochastic.calculate({ high, low, close, period: 14, signalPeriod: 3 }).map((x) => x.k);
  const slowK = SMA.calculate({ period: 3, values: rawK });
  const k = last(slowK);
  const d = last(SMA.calculate({ period: 3, values: slowK }));
  osc.push({ name: 'Stochastic %K', params: '14, 3, 3', value: k, signal: k < 20 && k > d ? 1 : k > 80 && k < d ? -1 : 0 });
  const cci = CCI.calculate({ high, low, close, period: 20 });
  osc.push({ name: 'CCI', params: '20', value: last(cci), signal: last(cci) < -100 && last(cci) > prev(cci) ? 1 : last(cci) > 100 && last(cci) < prev(cci) ? -1 : 0 });
  const wr = WilliamsR.calculate({ high, low, close, period: 14 });
  osc.push({ name: 'Williams %R', params: '14', value: last(wr), signal: last(wr) < -80 && last(wr) > prev(wr) ? 1 : last(wr) > -20 && last(wr) < prev(wr) ? -1 : 0 });
  const ao = AwesomeOscillator.calculate({ high, low, fastPeriod: 5, slowPeriod: 34 });
  osc.push({ name: 'Awesome Oscillator', params: '5, 34', value: last(ao), signal: last(ao) > 0 && last(ao) > prev(ao) ? 1 : last(ao) < 0 && last(ao) < prev(ao) ? -1 : 0 });

  const count = (items: OracleItem[]) => ({
    buy: items.filter((i) => i.signal === 1).length,
    neutral: items.filter((i) => i.signal === 0).length,
    sell: items.filter((i) => i.signal === -1).length,
  });
  const maScore = mean(ma.map((i) => i.signal));
  const oscScore = mean(osc.map((i) => i.signal));
  const overall = (maScore + oscScore) / 2;
  const c1 = count(ma);
  const c2 = count(osc);
  return {
    ma, osc, maScore, oscScore, overall,
    maRating: label(maScore), oscRating: label(oscScore), rating: label(overall),
    counts: { movingAverages: c1, oscillators: c2, summary: { buy: c1.buy + c2.buy, neutral: c1.neutral + c2.neutral, sell: c1.sell + c2.sell } },
  };
}
