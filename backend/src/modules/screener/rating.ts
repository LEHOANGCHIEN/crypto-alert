import type { TechRating } from '@prisma/client';
import { awesomeOscillator, cci, ema, macd, momentum, rsi, sma, stochastic, williamsR } from './indicators';

export const MA_PERIODS = [10, 20, 30, 50, 100, 200] as const;
export const MIN_CANDLES = 50;

export type Candle1d = { high: number; low: number; close: number };

/** Days of daily candles behind the 52-week high/low (SPEC §4.2). */
export const DAYS_52W = 365;

export type TechResult = {
  rsi14: number | null;
  sma50: number | null;
  sma200: number | null;
  maScore: number | null;
  oscScore: number | null;
  rating: TechRating | null;
  maRating: TechRating | null;
  oscRating: TechRating | null;
  high52w: number | null;
  low52w: number | null;
};

/** SPEC §4.2: s ≤ −0.5 STRONG_SELL · −0.5 < s ≤ −0.1 SELL · −0.1 < s < 0.1 NEUTRAL · 0.1 ≤ s < 0.5 BUY · s ≥ 0.5 STRONG_BUY. */
export function ratingLabel(s: number): TechRating {
  if (s <= -0.5) return 'STRONG_SELL';
  if (s <= -0.1) return 'SELL';
  if (s < 0.1) return 'NEUTRAL';
  if (s < 0.5) return 'BUY';
  return 'STRONG_BUY';
}

const sign = (x: number): number => (x > 0 ? 1 : x < 0 ? -1 : 0);
const mean = (xs: number[]): number | null => (xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length);

export type TechAction = 'BUY' | 'NEUTRAL' | 'SELL';
const ACTIONS: Record<number, TechAction> = { 1: 'BUY', 0: 'NEUTRAL', [-1]: 'SELL' };

/** One signal row (SPEC §4.2): `signal` is +1 / 0 / −1, or null when the indicator cannot be computed. */
export type TechItem = { name: string; params: string; value: number | null; signal: 1 | 0 | -1 | null };
export type TechGroupResult = { score: number | null; rating: TechRating | null; buy: number; neutral: number; sell: number; items: (Omit<TechItem, 'signal'> & { action: TechAction | null })[] };
export type TechAnalysis = { summary: TechGroupResult; movingAverages: TechGroupResult; oscillators: TechGroupResult };

const rising = (p: { value: number; previous: number | null }): boolean | null => (p.previous === null ? null : p.value > p.previous);
const falling = (p: { value: number; previous: number | null }): boolean | null => (p.previous === null ? null : p.value < p.previous);

function group(items: TechItem[], enough: boolean): TechGroupResult {
  const counted = enough ? items.filter((i) => i.signal !== null) : [];
  const score = mean(counted.map((i) => i.signal as number));
  return {
    score,
    rating: score === null ? null : ratingLabel(score),
    buy: counted.filter((i) => i.signal === 1).length,
    neutral: counted.filter((i) => i.signal === 0).length,
    sell: counted.filter((i) => i.signal === -1).length,
    items: items.map((i) => ({ name: i.name, params: i.params, value: i.value, action: enough && i.signal !== null ? ACTIONS[i.signal] : null })),
  };
}

/**
 * The single SPEC §4.2 implementation (screener and symbol technicals). `candles` ascending, last = open candle (included).
 * MA group: SMA and EMA of 10/20/30/50/100/200 vs the last close. Oscillators: RSI, MACD, Momentum, Stochastic, CCI,
 * Williams %R, Awesome Oscillator. Fewer than MIN_CANDLES candles: values are shown, no action, no rating.
 */
export function analyze(candles: Candle1d[]): TechAnalysis {
  const closes = candles.map((c) => c.close);
  const highs = candles.map((c) => c.high);
  const lows = candles.map((c) => c.low);
  const lastClose = closes[closes.length - 1];
  const enough = closes.length >= MIN_CANDLES;

  const ma: TechItem[] = [];
  for (const n of MA_PERIODS) {
    for (const [name, v] of [['SMA', sma(closes, n)], ['EMA', ema(closes, n)]] as const) {
      ma.push({ name, params: String(n), value: v, signal: v === null ? null : (sign(lastClose - v) as 1 | 0 | -1) });
    }
  }

  const osc: TechItem[] = [];
  const r = rsi(closes, 14);
  osc.push({ name: 'RSI', params: '14', value: r, signal: r === null ? null : r < 30 ? 1 : r > 70 ? -1 : 0 });
  const m = macd(closes);
  osc.push({ name: 'MACD', params: '12, 26, 9', value: m ? m.macd : null, signal: m ? (sign(m.macd - m.signal) as 1 | 0 | -1) : null });
  const mom = momentum(closes, 10);
  osc.push({ name: 'Momentum', params: '10', value: mom, signal: mom === null ? null : (sign(mom) as 1 | 0 | -1) });
  const st = stochastic(highs, lows, closes, 14, 3, 3);
  osc.push({ name: 'Stochastic %K', params: '14, 3, 3', value: st ? st.k : null, signal: st ? (st.k < 20 && st.k > st.d ? 1 : st.k > 80 && st.k < st.d ? -1 : 0) : null });
  const c = cci(highs, lows, closes, 20);
  osc.push({ name: 'CCI', params: '20', value: c ? c.value : null, signal: c ? (c.value < -100 && rising(c) ? 1 : c.value > 100 && falling(c) ? -1 : 0) : null });
  const w = williamsR(highs, lows, closes, 14);
  osc.push({ name: 'Williams %R', params: '14', value: w ? w.value : null, signal: w ? (w.value < -80 && rising(w) ? 1 : w.value > -20 && falling(w) ? -1 : 0) : null });
  const ao = awesomeOscillator(highs, lows, 5, 34);
  osc.push({ name: 'Awesome Oscillator', params: '5, 34', value: ao ? ao.value : null, signal: ao ? (ao.value > 0 && rising(ao) ? 1 : ao.value < 0 && falling(ao) ? -1 : 0) : null });

  const movingAverages = group(ma, enough);
  const oscillators = group(osc, enough);
  const overall = movingAverages.score === null || oscillators.score === null ? null : (movingAverages.score + oscillators.score) / 2;
  const summary: TechGroupResult = {
    score: overall,
    rating: overall === null ? null : ratingLabel(overall),
    buy: movingAverages.buy + oscillators.buy,
    neutral: movingAverages.neutral + oscillators.neutral,
    sell: movingAverages.sell + oscillators.sell,
    items: [],
  };
  return { summary, movingAverages, oscillators };
}

/** Screener rating of one pair from its 1d candles (limit 1000, last = open candle); 52-week high/low = last 365 daily candles. */
export function technicalRating(candles: Candle1d[]): TechResult {
  const closes = candles.map((c) => c.close);
  const empty: TechResult = { rsi14: null, sma50: null, sma200: null, maScore: null, oscScore: null, rating: null, maRating: null, oscRating: null, high52w: null, low52w: null };
  if (closes.length === 0) return empty;
  const year = candles.slice(-DAYS_52W);
  const base: TechResult = {
    ...empty,
    rsi14: rsi(closes, 14),
    sma50: sma(closes, 50),
    sma200: sma(closes, 200),
    high52w: Math.max(...year.map((c) => c.high)),
    low52w: Math.min(...year.map((c) => c.low)),
  };
  if (closes.length < MIN_CANDLES) return base;
  const a = analyze(candles);
  if (a.movingAverages.score === null || a.oscillators.score === null) return base;
  return { ...base, maScore: a.movingAverages.score, oscScore: a.oscillators.score, rating: a.summary.rating, maRating: a.movingAverages.rating, oscRating: a.oscillators.rating };
}
