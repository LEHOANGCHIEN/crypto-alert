import type { TechRating } from '@prisma/client';
import { ema, macd, momentum, rsi, sma } from './indicators';

export const MA_PERIODS = [10, 20, 30, 50, 100, 200] as const;
export const MIN_CANDLES = 50;

export type Candle1d = { high: number; low: number; close: number };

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

/**
 * Technical rating of one pair from its 1d candles (limit 365, last = open candle, included).
 * MA group: SMA and EMA of 10/20/30/50/100/200 vs the last close (an MA without enough candles is skipped).
 * Oscillators: RSI(14) < 30 → +1, > 70 → −1; MACD line vs signal; Momentum(10) sign.
 */
export function technicalRating(candles: Candle1d[]): TechResult {
  const closes = candles.map((c) => c.close);
  const last = closes[closes.length - 1];
  const empty: TechResult = { rsi14: null, sma50: null, sma200: null, maScore: null, oscScore: null, rating: null, maRating: null, oscRating: null, high52w: null, low52w: null };
  if (closes.length === 0) return empty;
  const base: TechResult = {
    ...empty,
    rsi14: rsi(closes, 14),
    sma50: sma(closes, 50),
    sma200: sma(closes, 200),
    high52w: Math.max(...candles.map((c) => c.high)),
    low52w: Math.min(...candles.map((c) => c.low)),
  };
  if (closes.length < MIN_CANDLES) return base;

  const ma: number[] = [];
  for (const n of MA_PERIODS) {
    for (const v of [sma(closes, n), ema(closes, n)]) if (v !== null) ma.push(sign(last - v));
  }
  const osc: number[] = [];
  if (base.rsi14 !== null) osc.push(base.rsi14 < 30 ? 1 : base.rsi14 > 70 ? -1 : 0);
  const m = macd(closes);
  if (m) osc.push(sign(m.macd - m.signal));
  const mom = momentum(closes, 10);
  if (mom !== null) osc.push(sign(mom));

  const maScore = mean(ma);
  const oscScore = mean(osc);
  if (maScore === null || oscScore === null) return base;
  const overall = (maScore + oscScore) / 2;
  return { ...base, maScore, oscScore, rating: ratingLabel(overall), maRating: ratingLabel(maScore), oscRating: ratingLabel(oscScore) };
}
