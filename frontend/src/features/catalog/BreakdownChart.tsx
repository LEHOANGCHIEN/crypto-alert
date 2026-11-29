import { useEffect, useRef } from 'react';
import { LineSeries, type IChartApi, type ISeriesApi, type UTCTimestamp } from 'lightweight-charts';
import type { GlobalHistoryPoint } from '../../shared/api/types';
import { useFormat } from '../../shared/format/useFormat';
import { useTheme } from '../../shared/theme/ThemeProvider';
import { applyBaseLocale, applyBaseTheme, createBaseChart } from '../chart';

export type BreakdownMode = 'total' | 'exBtc' | 'alts';

/** Total, excluding BTC, altcoins (excluding BTC and ETH) — AC-OVW-06. */
export function breakdownValue(p: GlobalHistoryPoint, mode: BreakdownMode): number {
  if (mode === 'exBtc') return p.totalMarketCapUsd * (1 - p.btcDominance / 100);
  if (mode === 'alts') return p.totalMarketCapUsd * (1 - (p.btcDominance + p.ethDominance) / 100);
  return p.totalMarketCapUsd;
}

/** Market cap breakdown line (1M history, bucket-averaged by the API). */
export function BreakdownChart({ points, mode }: { points: GlobalHistoryPoint[]; mode: BreakdownMode }) {
  const fmt = useFormat();
  const { theme } = useTheme();
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const lineRef = useRef<ISeriesApi<'Line'> | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { chart, colors } = createBaseChart(el);
    lineRef.current = chart.addSeries(LineSeries, { color: colors.accent, lineWidth: 2, priceLineVisible: false });
    chartRef.current = chart;
    return () => {
      chart.remove();
      chartRef.current = lineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!chartRef.current || !ref.current) return;
    const colors = applyBaseTheme(chartRef.current, ref.current);
    lineRef.current?.applyOptions({ color: colors.accent });
  }, [theme]);

  useEffect(() => {
    applyBaseLocale(chartRef.current!, fmt);
    chartRef.current?.applyOptions({ localization: { priceFormatter: (v: number) => fmt.compact(v) } });
  }, [fmt]);

  useEffect(() => {
    const el = ref.current;
    const data: { time: UTCTimestamp; value: number }[] = [];
    for (const p of points) {
      const time = Math.floor(p.t / 1000) as UTCTimestamp;
      if (data.length === 0 || time > data[data.length - 1].time) data.push({ time, value: breakdownValue(p, mode) });
    }
    lineRef.current?.setData(data);
    chartRef.current?.timeScale().fitContent();
    if (el) {
      el.dataset.mode = mode;
      el.dataset.pointCount = String(data.length);
      el.dataset.lastValue = data.length ? String(data[data.length - 1].value) : '';
    }
  }, [points, mode]);

  return <div ref={ref} data-testid="breakdown-chart" data-mode={mode} data-point-count="0" className="absolute inset-0" />;
}
