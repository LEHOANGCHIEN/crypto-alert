import type { Interval } from './market.types';

export const INTERVAL_MS: Record<Interval, number> = {
  '1m': 60_000,
  '5m': 300_000,
  '15m': 900_000,
  '1h': 3_600_000,
  '4h': 14_400_000,
  '1d': 86_400_000,
  '1w': 604_800_000,
};

/** Binance weekly candles open on Monday 00:00 UTC; the epoch (Thursday) is 4 days before the first Monday (1970-01-05). */
const WEEK_OFFSET_MS = 4 * 86_400_000;
export const intervalOffset = (interval: Interval): number => (interval === '1w' ? WEEK_OFFSET_MS : 0);

/** Open time of the candle of `interval` that contains `t` (epoch ms). */
export function alignOpen(interval: Interval, t: number): number {
  const ms = INTERVAL_MS[interval];
  const off = intervalOffset(interval);
  return Math.floor((t - off) / ms) * ms + off;
}
