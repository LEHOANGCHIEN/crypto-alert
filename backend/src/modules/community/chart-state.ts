/** The intervals of the chart and the klines endpoint. */
export const CHART_INTERVALS = ['1m', '5m', '15m', '1h', '4h', '1d', '1w'] as const;
export type ChartInterval = (typeof CHART_INTERVALS)[number];
export const CHART_TYPES = ['candles', 'bars', 'line', 'area'] as const;
const MA_SLOTS = 3;
const PERIOD_MIN = 2;
const PERIOD_MAX = 200;
const YEAR_2100 = 4_102_444_800;

/** API.md §2 `ChartState`: what "Open this chart" needs to draw the author's chart again. */
export type ChartState = {
  v: 1;
  symbol: string;
  interval: ChartInterval;
  chartType: (typeof CHART_TYPES)[number];
  indicators: { ma: { period: number; enabled: boolean }[]; rsi: boolean; macd: boolean; volume: boolean };
  range: { from: number; to: number };
};

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const bools = (o: Loose, keys: readonly string[]): boolean => keys.every((k) => typeof o[k] === 'boolean');

/**
 * Checks a chart state of the browser field by field and builds it anew, so nothing else is ever stored.
 * `null` = unusable, or about another pair or interval than the idea itself.
 */
export function parseChartState(raw: unknown, symbol: string, interval: ChartInterval): ChartState | null {
  if (!isObject(raw) || raw.v !== 1 || raw.symbol !== symbol || raw.interval !== interval) return null;
  const chartType = CHART_TYPES.find((t) => t === raw.chartType);
  const ind = raw.indicators;
  const range = raw.range;
  if (!chartType || !isObject(ind) || !bools(ind, ['rsi', 'macd', 'volume']) || !Array.isArray(ind.ma) || ind.ma.length !== MA_SLOTS) return null;
  const ma = ind.ma as unknown[];
  if (!ma.every((m) => isObject(m) && isInt(m.period, PERIOD_MIN, PERIOD_MAX) && typeof m.enabled === 'boolean')) return null;
  if (!isObject(range) || !isInt(range.from, 0, YEAR_2100) || !isInt(range.to, 0, YEAR_2100) || range.from >= range.to) return null;
  return {
    v: 1,
    symbol,
    interval,
    chartType,
    indicators: { ma: (ma as { period: number; enabled: boolean }[]).map(({ period, enabled }) => ({ period, enabled })), rsi: ind.rsi as boolean, macd: ind.macd as boolean, volume: ind.volume as boolean },
    range: { from: range.from, to: range.to },
  };
}
