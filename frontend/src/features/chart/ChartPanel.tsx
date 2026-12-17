import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { errorText } from '../../shared/i18n/errorText';
import { useKlines, useSymbols, useTickers } from '../../shared/market/queries';
import { useLiveKlines } from '../../shared/market/useLiveMarket';
import { useConnection } from '../../shared/socket/connection.store';
import { IndicatorMenu, useIndicatorData, useIndicatorSettings } from '../indicators';
import type { ChartState } from '../../shared/api/types';
import { CandleChart, type ChartHandle } from './CandleChart';
import { useMaximized } from '../../shared/layout/maximize.store';
import { ChartActions } from './ChartActions';
import { ChartHeaderStats } from './ChartHeaderStats';
import { useChartType } from './chart-type.store';
import { ChartTypeMenu } from './ChartTypeMenu';
import { ChartLegend } from './ChartLegend';
import { TimeframeBar } from './TimeframeBar';
import { IdeaBar } from './IdeaBar';
import { PublishBar } from './PublishBar';
import { PublishIdeaButton } from './PublishIdeaButton';
import { usePublishIdea } from './usePublishIdea';
import { useIdeaChart } from './useIdeaChart';

/** Center panel: header (symbol, price, 24h change), timeframe bar, candlestick chart with legend. */
export function ChartPanel() {
  const { t } = useTranslation();
  const { symbol = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const { idea, waiting, interval, restore } = useIdeaChart(symbol);
  const [hoveredTime, setHoveredTime] = useState<number | null>(null);
  const chartType = useChartType((s) => s.type);
  const maximized = useMaximized((s) => s.maximized);
  const chartRef = useRef<ChartHandle | null>(null);
  const onReady = useCallback((handle: ChartHandle | null) => {
    chartRef.current = handle;
  }, []);
  const publishing = params.get('publish') === '1';
  const dropPublish = useCallback(
    () =>
      setParams(
        (p) => {
          const next = new URLSearchParams(p);
          next.delete('publish');
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  // `?publish=1` belongs to the pair it was opened with: another pair drops it.
  const publishSymbol = useRef(symbol);
  useEffect(() => {
    if (publishSymbol.current !== symbol && publishing) dropPublish();
    publishSymbol.current = symbol;
  }, [symbol, publishing, dropPublish]);

  const symbols = useSymbols();
  const tickers = useTickers();
  const info = symbols.data?.find((s) => s.symbol === symbol);
  const unknown = symbols.isSuccess && !info;
  // With `?idea=` the interval is known only after the idea is loaded.
  const enabled = Boolean(info) && !waiting;
  const klines = useKlines(symbol, interval, enabled);
  useLiveKlines(symbol, interval, enabled);
  const live = useConnection((st) => st.klineLive === `${symbol}:${interval}`);
  const ticker = tickers.data?.find((x) => x.symbol === symbol);

  const candles = waiting ? undefined : klines.data;
  const indicatorSettings = useIndicatorSettings((s) => s.settings);
  const maPeriods = useMemo(() => indicatorSettings.ma.map((m) => m.period), [indicatorSettings]);
  const indicators = useIndicatorData(candles, maPeriods);
  const shownIndex = useMemo(() => {
    if (!candles?.length) return -1;
    const i = hoveredTime !== null ? candles.findIndex((c) => c.openTime === hoveredTime) : -1;
    return i >= 0 ? i : candles.length - 1;
  }, [candles, hoveredTime]);
  const shown = candles?.[shownIndex];

  const chartState = (): ChartState | null => {
    const visible = chartRef.current?.visibleRange();
    if (!visible || !candles?.length) return null;
    // A single visible bar still needs a range.
    return { v: 1, symbol, interval, chartType, indicators: indicatorSettings, range: { from: visible.from, to: Math.max(visible.to, visible.from + 60) } };
  };
  const capture = usePublishIdea(() => chartRef.current?.screenshot() ?? null, chartState);

  if (unknown || (klines.error as { code?: string } | null)?.code === 'SYMBOL_NOT_FOUND') {
    return (
      <div data-testid="chart-not-found" className="flex flex-1 flex-col items-center justify-center gap-3 p-4 text-center">
        <h2 className="text-section font-semibold">{t('chart.notFound.title')}</h2>
        <p className="text-text-muted">{t('chart.notFound.description')}</p>
        <Link to="/chart/BTCUSDT" data-testid="chart-not-found-link" className="h-8 rounded-button bg-accent px-4 text-body font-medium leading-8 text-bg">
          {t('chart.notFound.link')}
        </Link>
      </div>
    );
  }

  const fail = symbols.error ?? klines.error;
  const range = idea?.interval === interval ? idea.chartState.range : null;
  const tooOld = Boolean(range && candles?.length && range.to * 1000 < candles[0].openTime);

  return (
    <div
      data-testid="chart-panel"
      data-maximized={maximized}
      className={`flex min-h-0 flex-1 flex-col ${maximized ? 'fixed inset-0 z-50 bg-bg' : ''}`}
    >
      <ChartHeaderStats symbol={symbol} info={info} ticker={ticker} />
      <div className="@container flex min-h-toolbar shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-border px-3 py-1">
        <TimeframeBar
          active={interval}
          onChange={(i) =>
            setParams((p) => {
              const next = new URLSearchParams(p);
              next.set('tf', i);
              return next;
            })
          }
        />
        <ChartTypeMenu />
        <IndicatorMenu />
        <ChartActions symbol={symbol} interval={interval} screenshot={() => chartRef.current?.screenshot() ?? null}>
          <PublishIdeaButton screenshot={() => chartRef.current?.screenshot() ?? null} chartState={chartState} />
        </ChartActions>
      </div>
      {idea && <IdeaBar idea={idea} tooOld={tooOld} onRestore={restore} />}
      {publishing && <PublishBar onCapture={() => void capture.publish()} onCancel={dropPublish} disabled={capture.disabled} />}
      <div className="relative min-h-0 flex-1">
        {info && candles && (
          <CandleChart
            candles={candles}
            precision={info.pricePrecision}
            tickSize={info.tickSize}
            onHover={setHoveredTime}
            liveKey={live ? `${symbol}:${interval}` : ''}
            indicators={indicators}
            settings={indicatorSettings}
            chartType={chartType}
            onReady={onReady}
            range={tooOld ? null : range}
          />
        )}
        {info && candles && (
          <ChartLegend
            candle={shown}
            index={shownIndex}
            hovered={hoveredTime !== null}
            precision={info.pricePrecision}
            indicators={indicators}
            settings={indicatorSettings}
          />
        )}
        {fail ? (
          <div data-testid="chart-error" className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-text-muted">
            <p>{errorText(t, fail)}</p>
            <button type="button" onClick={() => void klines.refetch()} className="h-8 rounded-button bg-surface-2 px-3 text-body text-text">
              {t('market.retry')}
            </button>
          </div>
        ) : (
          (symbols.isPending || waiting || klines.isPending || klines.isFetching) &&
          !candles && (
            <div data-testid="chart-loading" role="status" className="absolute inset-0 flex items-center justify-center text-text-muted">
              {t('common.loading')}
            </div>
          )
        )}
      </div>
    </div>
  );
}
