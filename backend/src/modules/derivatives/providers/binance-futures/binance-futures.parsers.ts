import { SourceError } from '../../../sources/source.types';
import type { ForceOrder, FuturesTicker, PremiumIndexItem } from '../../derivatives.types';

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
    return typeof r.symbol === 'string' && mark !== null && funding !== null ? [{ symbol: r.symbol, markPrice: mark, fundingRate: funding }] : [];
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
