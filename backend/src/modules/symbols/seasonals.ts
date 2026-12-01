import type { Candle } from '../market/market.types';

export type SeasonalYear = { year: number; months: (number | null)[]; partialMonth: number | null };
export type Seasonals = { years: SeasonalYear[]; average: (number | null)[]; positiveShare: (number | null)[] };

export const SEASONAL_YEARS = 5;
const round = (v: number) => Math.round(v * 1e6) / 1e6;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * Monthly returns in % from daily candles (ascending; the last one may be the open candle), UTC months.
 * Return of a month = its last daily close / the last daily close of the previous month − 1; the first listed month uses its first open.
 * Newest year first, at most 5 years including the current one; years without any value are left out. The month still in
 * progress is reported (and flagged in `partialMonth`) but left out of `average` and `positiveShare`.
 */
export function computeSeasonals(candles: Candle[], now: number): Seasonals {
  const months = new Map<number, { firstOpen: number; lastClose: number }>();
  for (const c of candles) {
    const d = new Date(c.openTime);
    const key = d.getUTCFullYear() * 12 + d.getUTCMonth();
    const m = months.get(key);
    if (m) m.lastClose = c.close;
    else months.set(key, { firstOpen: c.open, lastClose: c.close });
  }
  const keys = [...months.keys()].sort((a, b) => a - b);
  const returns = new Map<number, number>();
  keys.forEach((key, i) => {
    const m = months.get(key)!;
    const prev = months.get(key - 1);
    const base = prev ? prev.lastClose : i === 0 ? m.firstOpen : null;
    if (base !== null && base > 0) returns.set(key, round((m.lastClose / base - 1) * 100));
  });

  const nowD = new Date(now);
  const currentYear = nowD.getUTCFullYear();
  const currentMonth = nowD.getUTCMonth();
  const years: SeasonalYear[] = [];
  for (let year = currentYear; year > currentYear - SEASONAL_YEARS; year--) {
    const values = Array.from({ length: 12 }, (_, m) => returns.get(year * 12 + m) ?? null);
    if (values.every((v) => v === null)) continue;
    years.push({ year, months: values, partialMonth: year === currentYear && values[currentMonth] !== null ? currentMonth : null });
  }

  const complete = (y: SeasonalYear, m: number): number | null => (y.partialMonth === m ? null : y.months[m]);
  const average = Array.from({ length: 12 }, (_, m) => {
    const xs = years.map((y) => complete(y, m)).filter((v): v is number => v !== null);
    return xs.length === 0 ? null : round(mean(xs));
  });
  const positiveShare = Array.from({ length: 12 }, (_, m) => {
    const xs = years.map((y) => complete(y, m)).filter((v): v is number => v !== null);
    return xs.length === 0 ? null : round((xs.filter((v) => v > 0).length / xs.length) * 100);
  });
  return { years, average, positiveShare };
}
