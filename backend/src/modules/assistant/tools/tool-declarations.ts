import type { ToolDeclaration, ToolSchema } from '../../ai/llm-provider.interface';
import { TECHNICALS_INTERVALS } from '../../symbols/dto/symbols.dto';
import { FILTER_VALUES, RATING_VALUES, SINGLE_KEYS, SORT_IDS } from '../../screener/screener-query';

/** reviews/phase-7f-assistant.decision.md §3: the declarations sent to the model, exactly as Gemini receives them (upper-case types). */
export const TOOL_NAMES = [
  'get_market_snapshot',
  'get_technicals',
  'get_price_history',
  'get_derivatives',
  'get_market_overview',
  'search_news',
  'screen_coins',
  'draft_alert',
  'decline',
] as const;
export type ToolName = (typeof TOOL_NAMES)[number];

export const DECLINE_REASONS = ['investment_advice', 'off_topic', 'unsafe', 'personal_data'] as const;
export const ALERT_CONDITIONS = ['ABOVE', 'BELOW'] as const;
export const SCREEN_LIMIT_MAX = 10;
export const HISTORY_BARS = { min: 2, max: 60 } as const;
export const NEWS_DAYS = { min: 1, max: 30, default: 7 } as const;

const symbol: ToolSchema = { type: 'STRING', description: 'Coin ticker or Binance USDT pair, for example BTC or BTCUSDT.', maxLength: 20 };
const interval: ToolSchema = { type: 'STRING', format: 'enum', enum: TECHNICALS_INTERVALS, description: 'Candle interval.' };

const filterProperties: Record<string, ToolSchema> = Object.fromEntries(
  SINGLE_KEYS.map((k) => [k, { type: 'STRING', format: 'enum', enum: FILTER_VALUES[k] } satisfies ToolSchema]),
);

export const TOOL_DECLARATIONS: readonly ToolDeclaration[] = [
  {
    name: 'get_market_snapshot',
    description:
      'Current market data of 1 to 5 coins: last price, change over 24 hours, 7 days, 30 days and 1 year in %, 52-week high and low, market cap, 24-hour volume, daily RSI 14, SMA 50 and 200, technical rating, funding rate and open interest.',
    parameters: { type: 'OBJECT', properties: { symbols: { type: 'ARRAY', items: symbol, minItems: 1, maxItems: 5 } }, required: ['symbols'] },
  },
  {
    name: 'get_technicals',
    description: 'Technical analysis of one coin on one interval: summary rating and every moving average and oscillator with its value and action.',
    parameters: { type: 'OBJECT', properties: { symbol, interval }, required: ['symbol', 'interval'] },
  },
  {
    name: 'get_price_history',
    description: 'The last 2 to 60 candles of one coin: first open, last close, change in %, highest high, lowest low and every close.',
    parameters: {
      type: 'OBJECT',
      properties: { symbol, interval, bars: { type: 'INTEGER', minimum: HISTORY_BARS.min, maximum: HISTORY_BARS.max, description: 'Number of candles.' } },
      required: ['symbol', 'interval', 'bars'],
    },
  },
  {
    name: 'get_derivatives',
    description: 'Perpetual futures data of one coin: funding rate, next funding time, open interest and its 30-day change, long/short ratio, liquidations of the last 24 hours.',
    parameters: { type: 'OBJECT', properties: { symbol }, required: ['symbol'] },
  },
  {
    name: 'get_market_overview',
    description: 'The whole crypto market: Fear & Greed index, total market cap and its 24-hour change, BTC dominance, top 5 gainers and top 5 losers of 24 hours.',
  },
  {
    name: 'search_news',
    description: 'Searches the stored crypto news of this website. Returns at most 5 articles with id, title, source, time, summary and key points.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', minLength: 2, maxLength: 200, description: 'What to search for.' },
        symbol: { ...symbol, description: 'Only news about this coin (optional).' },
        days: { type: 'INTEGER', minimum: NEWS_DAYS.min, maximum: NEWS_DAYS.max, description: `Only news of the last N days (default ${NEWS_DAYS.default}).` },
      },
      required: ['query'],
    },
  },
  {
    name: 'screen_coins',
    description: 'Finds coins with the screener of this website by fixed filter values, sorted. Returns the number of matches, at most 10 rows and the screener link.',
    parameters: {
      type: 'OBJECT',
      properties: {
        filters: {
          type: 'OBJECT',
          properties: { ...filterProperties, rating: { type: 'ARRAY', items: { type: 'STRING', format: 'enum', enum: RATING_VALUES } } },
          required: [],
        },
        sort: { type: 'STRING', format: 'enum', enum: SORT_IDS },
        dir: { type: 'STRING', format: 'enum', enum: ['asc', 'desc'] },
        limit: { type: 'INTEGER', minimum: 1, maximum: SCREEN_LIMIT_MAX },
      },
      required: [],
    },
  },
  {
    name: 'draft_alert',
    description: 'Drafts a price alert for the user to confirm. It never creates the alert: the user presses a button.',
    parameters: {
      type: 'OBJECT',
      properties: {
        symbol,
        condition: { type: 'STRING', format: 'enum', enum: ALERT_CONDITIONS, description: 'ABOVE: price rises to or above the target; BELOW: falls to or below it.' },
        targetPrice: { type: 'NUMBER', description: 'The target price in USDT exactly as the user wrote it.' },
      },
      required: ['symbol', 'condition', 'targetPrice'],
    },
  },
  {
    name: 'decline',
    description: 'Call this when you refuse a request, with the reason; then write a short polite answer.',
    parameters: { type: 'OBJECT', properties: { reason: { type: 'STRING', format: 'enum', enum: DECLINE_REASONS } }, required: ['reason'] },
  },
];
