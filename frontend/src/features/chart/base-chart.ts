import { createChart, type IChartApi, type TickMarkType, type Time } from 'lightweight-charts';
import { chartThemeOptions, publishChartColors, readChartColors, type ChartColors } from './chart-theme';

/** Token-colored Lightweight Charts instance for the dashboard cards; the attribution logo stays on (CLAUDE.md). */
export function createBaseChart(el: HTMLElement): { chart: IChartApi; colors: ChartColors } {
  const colors = readChartColors();
  const base = chartThemeOptions(colors);
  const chart = createChart(el, {
    autoSize: true,
    ...base,
    layout: { ...base.layout, attributionLogo: true, fontFamily: "'Roboto Mono', ui-monospace, monospace" },
    timeScale: { ...base.timeScale, timeVisible: false, secondsVisible: false },
    handleScroll: false,
    handleScale: false,
  });
  publishChartColors(el, colors);
  return { chart, colors };
}

/** Re-applies theme tokens after a theme toggle. */
export function applyBaseTheme(chart: IChartApi, el: HTMLElement): ChartColors {
  const colors = readChartColors();
  chart.applyOptions(chartThemeOptions(colors));
  publishChartColors(el, colors);
  return colors;
}

/** Locale / timezone aware time axis and crosshair labels (epoch seconds in, text out). */
export function applyBaseLocale(chart: IChartApi, fmt: { dateTime: (ms: number) => string; tickMark: (ms: number, type: number) => string }): void {
  chart.applyOptions({
    localization: { timeFormatter: (t: number) => fmt.dateTime(t * 1000) },
    timeScale: { tickMarkFormatter: (time: Time, tickType: TickMarkType) => fmt.tickMark((time as number) * 1000, tickType) },
  });
}
