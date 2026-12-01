import { SourceError } from '../../../sources/source.types';
import type { DailyPoint, ForceOrder, FuturesTicker, PremiumIndexItem } from '../../derivatives.types';

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? n : null;
};

const list = (body: unknown): Record<string, unknown>[] => {
  if (!Array.isArray(body)) throw new SourceError('INVALID_RESPONSE');
  return body.filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null);
};

/** `GET /fapi/v1/premiumIndex` (all symbols) */
export function parsePremiumIndex(body: unknown): PremiumIndexItem[] {
  return list(body).flatMap((r) => {
    const mark = num(r.markPrice);
    const funding = num(r.lastFundingRate);
    return typeof r.symbol === 'string' && mark !== null && funding !== null ? [{ symbol: r.symbol, markPrice: mark, fundingRate: funding, nextFundingTime: num(r.nextFundingTime) }] : [];
  });
}

/** `GET /fapi/v1/ticker/24hr` (all symbols) */
export function parseFuturesTickers(body: unknown): FuturesTicker[] {
  return list(body).flatMap((r) => {
    const q = num(r.quoteVolume);
    return typeof r.symbol === 'string' && q !== null ? [{ symbol: r.symbol, quoteVolume: q }] : [];
  });
}

/** `GET /fapi/v1/openInterest?symbol=` → `{ openInterest: "10659.509" }` (base-asset units) */
export function parseOpenInterest(body: unknown): number {
  const v = num((body as { openInterest?: unknown } | null)?.openInterest);
  if (v === null || v < 0) throw new SourceError('INVALID_RESPONSE');
  return v;
}

/** `GET /futures/data/globalLongShortAccountRatio?period=5m&limit=1` → `[{ longShortRatio: "1.84" }]` */
export function parseLongShortRatio(body: unknown): number | null {
  const rows = list(body);
  return rows.length === 0 ? null : num(rows[rows.length - 1].longShortRatio);
}

/**
 * `!forceOrder@arr` message → a liquidation, or null. A SELL force order is a liquidated long, a BUY a liquidated short.
 * USD value = average fill price × filled quantity (falls back to price × quantity).
 */
export function parseForceOrder(message: unknown): ForceOrder | null {
  const m = message as { e?: unknown; E?: unknown; o?: Record<string, unknown> } | null;
  const o = m?.o;
  if (!m || m.e !== 'forceOrder' || !o) return null;
  const side = o.S === 'BUY' || o.S === 'SELL' ? o.S : null;
  const price = num(o.ap) || num(o.p);
  const qty = num(o.z) || num(o.q);
  const at = num(o.T) ?? num(m.E) ?? Date.now();
  if (typeof o.s !== 'string' || !side || !price || !qty) return null;
  return { symbol: o.s, side, usd: price * qty, at };
}

const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** `GET /futures/data/openInterestHist?period=1d` → `[{ sumOpenInterestValue: "1.2e9", timestamp }]`; one point per UTC day (the last row of a day wins). */
export function parseOpenInterestHist(body: unknown): DailyPoint[] {
  const byDay = new Map<string, number>();
  for (const r of list(body)) {
    const v = num(r.sumOpenInterestValue);
    const t = num(r.timestamp);
    if (v !== null && v >= 0 && t !== null) byDay.set(dayOf(t), v);
  }
  return [...byDay.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([day, value]) => ({ day, value }));
}

export const FUNDING_LIMIT = 1000;

/** 00:00 UTC of (today − days + 1): the first instant of the oldest day of a `days`-day window (today included). */
export const fundingWindowStart = (days: number, now = Date.now()): number => Math.floor(now / 86_400_000) * 86_400_000 - (days - 1) * 86_400_000;

/**
 * `GET /fapi/v1/fundingRate` → `[{ fundingRate: "0.0001", fundingTime }]`; mean of the settlements of each UTC day (any cadence: 8h, 4h, 1h).
 * Only days that the response covers completely are returned: a day that starts before `windowStartMs` (the request's `startTime`)
 * is dropped, and so is the last day when the response is full (`rows.length >= limit`, the window was cut at its end).
 * Without `opts` every day found is returned.
 */
export function parseFundingHistory(body: unknown, opts?: { windowStartMs: number; limit?: number }): DailyPoint[] {
  const rows = list(body);
  const byDay = new Map<string, number[]>();
  for (const r of rows) {
    const v = num(r.fundingRate);
    const t = num(r.fundingTime);
    if (v === null || t === null) continue;
    byDay.set(dayOf(t), [...(byDay.get(dayOf(t)) ?? []), v]);
  }
  let days = [...byDay.keys()].sort();
  if (opts) {
    days = days.filter((d) => Date.parse(`${d}T00:00:00.000Z`) >= opts.windowStartMs);
    if (rows.length >= (opts.limit ?? FUNDING_LIMIT)) days = days.slice(0, -1);
  }
  return days.map((day) => {
    const xs = byDay.get(day)!;
    return { day, value: xs.reduce((a, b) => a + b, 0) / xs.length };
  });
}

/** `GET /futures/data/globalLongShortAccountRatio?period=1d` → `[{ longShortRatio: "1.84", timestamp }]`. */
export function parseLongShortHistory(body: unknown): DailyPoint[] {
  const byDay = new Map<string, number>();
  for (const r of list(body)) {
    const v = num(r.longShortRatio);
    const t = num(r.timestamp);
    if (v !== null && v > 0 && t !== null) byDay.set(dayOf(t), v);
  }
  return [...byDay.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([day, value]) => ({ day, value }));
}
