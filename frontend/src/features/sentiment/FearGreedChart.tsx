import { useEffect, useRef } from 'react';
import { LineSeries, LineStyle, type IChartApi, type IPriceLine, type ISeriesApi, type UTCTimestamp } from 'lightweight-charts';
import type { FearGreed } from '../../shared/api/types';
import { useFormat } from '../../shared/format/useFormat';
import { useTheme } from '../../shared/theme/ThemeProvider';
import { applyBaseLocale, applyBaseTheme, createBaseChart, readChartColors } from '../chart';

/** Fear & Greed line with guide lines at 25 and 75 (AC-OVW-06). Not a price series: the warning token, never up/down. */
export function FearGreedChart({ history }: { history: FearGreed['history'] }) {
  const fmt = useFormat();
  const { theme } = useTheme();
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const lineRef = useRef<ISeriesApi<'Line'> | null>(null);
  const guidesRef = useRef<IPriceLine[]>([]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { chart } = createBaseChart(el);
    const c = readChartColors();
    const line = chart.addSeries(LineSeries, { color: cssWarning(), lineWidth: 2, priceLineVisible: false, lastValueVisible: false, autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }) });
    guidesRef.current = [25, 75].map((price) => line.createPriceLine({ price, color: c.crosshair, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: '' }));
    chartRef.current = chart;
    lineRef.current = line;
    return () => {
      chart.remove();
      chartRef.current = lineRef.current = null;
      guidesRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (!chartRef.current || !ref.current) return;
    applyBaseTheme(chartRef.current, ref.current);
    lineRef.current?.applyOptions({ color: cssWarning() });
    for (const g of guidesRef.current) g.applyOptions({ color: readChartColors().crosshair });
  }, [theme]);

  useEffect(() => {
    applyBaseLocale(chartRef.current!, fmt);
    chartRef.current?.applyOptions({ localization: { priceFormatter: (v: number) => fmt.decimal(v, 0) } });
  }, [fmt]);

  useEffect(() => {
    const el = ref.current;
    lineRef.current?.setData(history.map((h) => ({ time: (Date.parse(`${h.day}T00:00:00Z`) / 1000) as UTCTimestamp, value: h.value })));
    chartRef.current?.timeScale().fitContent();
    if (el) {
      el.dataset.pointCount = String(history.length);
      el.dataset.lastValue = history.length ? String(history[history.length - 1].value) : '';
    }
  }, [history]);

  return <div ref={ref} data-testid="fg-chart" data-point-count="0" data-guides="25,75" className="absolute inset-0" />;
}

const cssWarning = (): string => getComputedStyle(document.documentElement).getPropertyValue('--color-warning').trim();
