import { useEffect, useRef, useState } from 'react';
import { HistogramSeries, LineSeries, type IChartApi, type ISeriesApi, type UTCTimestamp } from 'lightweight-charts';
import type { GlobalHistoryPoint } from '../../shared/api/types';
import { useFormat } from '../../shared/format/useFormat';
import { useTheme } from '../../shared/theme/ThemeProvider';
import { applyBaseLocale, applyBaseTheme, createBaseChart } from '../chart';

type Tip = { x: number; time: number; cap: number; volume: number };

/** Strictly ascending seconds (a bucket average can never repeat a second, but the chart refuses duplicates). */
function toSeries(points: GlobalHistoryPoint[]) {
  const out: { time: UTCTimestamp; cap: number; volume: number }[] = [];
  for (const p of points) {
    const time = Math.floor(p.t / 1000) as UTCTimestamp;
    if (out.length === 0 || time > out[out.length - 1].time) out.push({ time, cap: p.totalMarketCapUsd, volume: p.totalVolumeUsd });
  }
  return out;
}

/** Total market cap (line) and 24h volume (bars) with a crosshair tooltip: time in the user's timezone + both values (AC-OVW-02). */
export function GlobalChart({ points, testId = 'global-chart', showVolume = true }: { points: GlobalHistoryPoint[]; testId?: string; showVolume?: boolean }) {
  const fmt = useFormat();
  const { theme } = useTheme();
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const lineRef = useRef<ISeriesApi<'Line'> | null>(null);
  const barsRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { chart, colors } = createBaseChart(el);
    const bars = chart.addSeries(HistogramSeries, { priceScaleId: 'volume', color: colors.accentSoft, priceLineVisible: false, lastValueVisible: false });
    chart.priceScale('volume').applyOptions({ scaleMargins: { top: 0.75, bottom: 0 } });
    const line = chart.addSeries(LineSeries, { color: colors.accent, lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
    chart.priceScale('right').applyOptions({ scaleMargins: { top: 0.08, bottom: 0.3 } });
    chartRef.current = chart;
    lineRef.current = line;
    barsRef.current = bars;
    chart.subscribeCrosshairMove((param) => {
      const cap = (param.seriesData.get(line) as { value?: number } | undefined)?.value;
      const volume = (param.seriesData.get(bars) as { value?: number } | undefined)?.value;
      if (param.time === undefined || !param.point || cap === undefined) setTip(null);
      else setTip({ x: param.point.x, time: (param.time as number) * 1000, cap, volume: volume ?? 0 });
    });
    return () => {
      chart.remove();
      chartRef.current = lineRef.current = barsRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    const el = ref.current;
    if (!chart || !el) return;
    const colors = applyBaseTheme(chart, el);
    lineRef.current?.applyOptions({ color: colors.accent });
    barsRef.current?.applyOptions({ color: colors.accentSoft });
  }, [theme]);

  useEffect(() => {
    applyBaseLocale(chartRef.current!, fmt);
    chartRef.current?.applyOptions({ localization: { priceFormatter: (v: number) => fmt.compact(v) } });
  }, [fmt]);

  useEffect(() => {
    const el = ref.current;
    const series = toSeries(points);
    lineRef.current?.setData(series.map((s) => ({ time: s.time, value: s.cap })));
    barsRef.current?.setData(showVolume ? series.map((s) => ({ time: s.time, value: s.volume })) : []);
    chartRef.current?.timeScale().fitContent();
    if (el) {
      const last = series[series.length - 1];
      el.dataset.pointCount = String(series.length);
      el.dataset.lastCap = last ? String(last.cap) : '';
      el.dataset.lastVolume = last ? String(last.volume) : '';
      el.dataset.firstTime = series[0] ? String(series[0].time * 1000) : '';
    }
  }, [points, showVolume]);

  return (
    <div className="relative h-full w-full">
      <div ref={ref} data-testid={testId} data-point-count="0" className="absolute inset-0" />
      {tip && (
        <div
          data-testid={`${testId}-tooltip`}
          data-time={tip.time}
          data-cap={tip.cap}
          data-volume={tip.volume}
          style={{ left: Math.max(8, tip.x - 80), top: 8 }}
          className="pointer-events-none absolute z-10 flex flex-col gap-0.5 rounded-input border border-border bg-surface px-2 py-1 font-mono text-meta"
        >
          <span className="text-text-muted">{fmt.dateTime(tip.time)}</span>
          <span data-testid={`${testId}-tooltip-cap`} className="text-body font-semibold text-text">{fmt.usd(tip.cap)}</span>
          {showVolume && <span data-testid={`${testId}-tooltip-volume`} className="text-text-muted">{fmt.usd(tip.volume)}</span>}
        </div>
      )}
    </div>
  );
}
