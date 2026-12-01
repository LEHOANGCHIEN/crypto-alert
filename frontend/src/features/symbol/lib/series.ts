import type { LiquidationPoint } from '../../../shared/api/types';

/** `HH:MM:SS` of a remaining time in ms (never negative); hours are not capped (an 8 h funding interval stays below 08:00:00). */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(Math.floor(total / 3600))}:${p(Math.floor((total % 3600) / 60))}:${p(total % 60)}`;
}

/** Sum of the long and short liquidations of a bucket list (the "24h total" of the card). */
export const liquidationTotal = (points: LiquidationPoint[]): { long: number; short: number; total: number } => {
  const long = points.reduce((s, p) => s + p.longUsd, 0);
  const short = points.reduce((s, p) => s + p.shortUsd, 0);
  return { long, short, total: long + short };
};

/** y of a bar value in a box of `height` for a series scaled to [0, max] (or [-max, max] when it has negatives). */
export function barBox(value: number, min: number, max: number, height: number): { y: number; h: number } {
  const lo = Math.min(0, min);
  const hi = Math.max(0, max);
  const span = hi - lo || 1;
  const zero = height - ((0 - lo) / span) * height;
  const y = height - ((value - lo) / span) * height;
  return { y: Math.min(y, zero), h: Math.abs(zero - y) };
}
