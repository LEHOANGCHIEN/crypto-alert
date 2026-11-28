import type { FearGreedClass } from '@prisma/client';

export type FearGreedEntry = { day: string; value: number };

/** The only place that knows alternative.me (CLAUDE.md rule 7). */
export interface SentimentProvider {
  readonly name: 'alternative-me' | 'mock';
  /** Up to `limit` daily values, ascending by day (UTC, `YYYY-MM-DD`). */
  getFearGreed(limit: number): Promise<FearGreedEntry[]>;
}

export const SENTIMENT_PROVIDER = Symbol('SENTIMENT_PROVIDER');

/** SPEC §4: 0–24 Extreme fear · 25–46 Fear · 47–54 Neutral · 55–75 Greed · 76–100 Extreme greed. */
export function classify(value: number): FearGreedClass {
  if (value <= 24) return 'EXTREME_FEAR';
  if (value <= 46) return 'FEAR';
  if (value <= 54) return 'NEUTRAL';
  if (value <= 75) return 'GREED';
  return 'EXTREME_GREED';
}
