import { z } from 'zod';
import { decimalPlaces, MAX_PRICE } from '../../../common/validators';
import { TECHNICALS_INTERVALS } from '../../symbols/dto/symbols.dto';
import { FILTER_VALUES, RATING_VALUES, SORT_IDS } from '../../screener/screener-query';
import { ALERT_CONDITIONS, DECLINE_REASONS, HISTORY_BARS, NEWS_DAYS, SCREEN_LIMIT_MAX, type ToolName } from './tool-declarations';

/**
 * Our own validation of the model's arguments, before any tool runs (decision §3: invalid → `INVALID_ARGS`). Objects are strict:
 * an unknown key is invalid, so the model cannot pass something we did not declare.
 */

/** "btc", "BTC/USDT", " eth-usdt " → the USDT pair name ("BTCUSDT"); the registry then decides whether it exists. */
export function normaliseSymbol(raw: string): string {
  const s = raw.normalize('NFC').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return s.endsWith('USDT') && s.length > 4 ? s : `${s}USDT`;
}

const symbol = z
  .string()
  .trim()
  .min(1)
  .max(20)
  .transform(normaliseSymbol)
  .refine((s) => s.length <= 24);
const interval = z.enum(TECHNICALS_INTERVALS);
const int = (min: number, max: number) => z.number().int().min(min).max(max);

const filters = z
  .object({
    cap: z.enum(FILTER_VALUES.cap),
    ch24: z.enum(FILTER_VALUES.ch24),
    ch7d: z.enum(FILTER_VALUES.ch7d),
    price: z.enum(FILTER_VALUES.price),
    vol: z.enum(FILTER_VALUES.vol),
    rsi: z.enum(FILTER_VALUES.rsi),
    funding: z.enum(FILTER_VALUES.funding),
    near: z.enum(FILTER_VALUES.near),
    rating: z.array(z.enum(RATING_VALUES)).max(RATING_VALUES.length),
  })
  .partial()
  .strict();

/** `PriceField` of `POST /alerts` (API.md §3.5): > 0, ≤ 1e15, at most 8 decimals. */
const price = z
  .number()
  .positive()
  .max(MAX_PRICE)
  .refine((v) => decimalPlaces(v) <= 8);

export const TOOL_ARGS = {
  get_market_snapshot: z.object({ symbols: z.array(symbol).min(1).max(5) }).strict(),
  get_technicals: z.object({ symbol, interval }).strict(),
  get_price_history: z.object({ symbol, interval, bars: int(HISTORY_BARS.min, HISTORY_BARS.max) }).strict(),
  get_derivatives: z.object({ symbol }).strict(),
  get_market_overview: z.object({}).strict(),
  search_news: z
    .object({ query: z.string().trim().min(2).max(200), symbol: symbol.optional(), days: int(NEWS_DAYS.min, NEWS_DAYS.max).default(NEWS_DAYS.default) })
    .strict(),
  screen_coins: z
    .object({
      filters: filters.default({}),
      sort: z.enum(SORT_IDS).default('marketCap'),
      dir: z.enum(['asc', 'desc']).default('desc'),
      limit: int(1, SCREEN_LIMIT_MAX).default(SCREEN_LIMIT_MAX),
    })
    .strict(),
  draft_alert: z.object({ symbol, condition: z.enum(ALERT_CONDITIONS), targetPrice: price }).strict(),
  decline: z.object({ reason: z.enum(DECLINE_REASONS) }).strict(),
} satisfies Record<ToolName, z.ZodType>;

export type ToolArgs = { [K in ToolName]: z.output<(typeof TOOL_ARGS)[K]> };
