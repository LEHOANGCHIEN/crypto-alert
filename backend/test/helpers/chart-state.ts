import type { ChartState } from '../../src/modules/community/chart-state';

export const chartState = (over: Partial<ChartState> = {}): ChartState => ({
  v: 1,
  symbol: 'BTCUSDT',
  interval: '4h',
  chartType: 'line',
  indicators: { ma: [{ period: 7, enabled: false }, { period: 25, enabled: true }, { period: 99, enabled: true }], rsi: true, macd: false, volume: true },
  range: { from: 1_790_000_000, to: 1_791_000_000 },
  ...over,
});
