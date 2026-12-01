import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Candle, SymbolInfo } from '../../shared/api/types';
import { priceDirection } from '../../shared/format';
import { useFormat } from '../../shared/format/useFormat';
import { Pill } from '../../shared/ui/Pill';
import { SourceUnavailable } from '../../shared/ui/SourceUnavailable';
import { rangeChange, tileChange } from './lib/performance';
import { chartQuery, DEFAULT_RANGE, isCapRange, queryId, RANGES, TILE_BASES, type Range } from './lib/ranges';
import { useMarketCapHistory } from './queries';
import { RangeChart } from './RangeChart';
import { useRangeKlines } from './useCoinData';

type Mode = 'price' | 'cap';
const DIRECTION_CLASS = { up: 'text-up', down: 'text-down', flat: 'text-text-muted' } as const;

const asCandles = (points: { t: number; marketCapUsd: number }[]): Candle[] =>
  points.map((p) => ({ openTime: p.t, closeTime: p.t, open: p.marketCapUsd, high: p.marketCapUsd, low: p.marketCapUsd, close: p.marketCapUsd, volume: 0, quoteVolume: 0, isClosed: true }));

/**
 * Overview chart (AC-COIN-02, AC-COIN-03, AC-SYM-01): Price / Market cap pill switch (market cap only for the top-20 coins),
 * range buttons that show their own performance, area chart of the selected range.
 */
export function PriceChartSection({ symbol, info, hasMarketCap }: { symbol: string; info: SymbolInfo; hasMarketCap: boolean }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const [range, setRange] = useState<Range>(DEFAULT_RANGE);
  const [mode, setMode] = useState<Mode>('price');
  const [openedAt] = useState(() => Date.now()); // fixed for the visit, so the YTD limit does not change under the chart
  const ytdDays = fmt.daysSinceYearStart(openedAt);
  const capMode = mode === 'cap' && hasMarketCap;

  // The price chart asks for exactly the interval × limit of the range; the buttons' performance shares the base queries.
  const chart = useRangeKlines(symbol, chartQuery(range, ytdDays), { enabled: !capMode, fresh: true });
  const bases = TILE_BASES.map((q) => useRangeKlines(symbol, q, { enabled: true })); // eslint-disable-line react-hooks/rules-of-hooks -- fixed-length list
  const byId = Object.fromEntries(TILE_BASES.map((q, i) => [queryId(q), bases[i].data]));
  const changes = Object.fromEntries(RANGES.map((r) => [r, tileChange(r, ytdDays, byId)])) as Record<Range, number | null | undefined>;
  const cap = useMarketCapHistory(symbol, isCapRange(range) ? range : '1M', capMode && isCapRange(range));
  const capCandles = useMemo(() => asCandles(cap.data ?? []), [cap.data]);

  const candles = capMode ? capCandles : (chart.data ?? []);
  const change = rangeChange(candles);
  const direction = change === null ? 'flat' : change > 0 ? 'up' : change < 0 ? 'down' : 'flat';
  const pending = capMode ? cap.isPending : chart.isPending;

  const choose = (next: Mode) => {
    setMode(next);
    if (next === 'cap' && !isCapRange(range)) setRange('1M'); // market cap history only covers 1M … 1Y
  };

  return (
    <section aria-label={t('coin.chart', { pair: `${info.baseAsset}/${info.quoteAsset}` })} className="rounded-card border border-border bg-surface p-4">
      {hasMarketCap && (
        <div role="tablist" aria-label={t('symbol.chartMode.label')} className="mb-3 flex gap-2">
          <Pill testId="coin-mode-price" active={mode === 'price'} onClick={() => choose('price')}>
            {t('symbol.chartMode.price')}
          </Pill>
          <Pill testId="coin-mode-cap" active={mode === 'cap'} onClick={() => choose('cap')}>
            {t('symbol.chartMode.cap')}
          </Pill>
        </div>
      )}
      <div className="relative h-80 sm:h-96">
        <RangeChart key={capMode ? 'cap' : 'price'} mode={capMode ? 'cap' : 'price'} candles={candles} range={range} direction={direction} precision={info.pricePrecision} />
        {pending && <p className="absolute inset-0 flex items-center justify-center text-body text-text-muted">{t('common.loading')}</p>}
        {capMode && cap.isError && <SourceUnavailable className="absolute inset-0" />}
      </div>
      <div role="group" aria-label={t('coin.ranges.label')} className="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-10">
        {RANGES.map((r) => {
          const pct = changes[r];
          const dir = typeof pct === 'number' ? priceDirection(pct) : 'flat';
          const disabled = capMode && !isCapRange(r);
          return (
            <button
              key={r}
              type="button"
              data-testid={`coin-range-${r}`}
              aria-pressed={range === r}
              disabled={disabled}
              title={disabled ? t('symbol.chartMode.capRangeHint') : undefined}
              onClick={() => setRange(r)}
              className={`flex min-w-0 flex-col items-center gap-0.5 rounded-input border px-1 py-2 disabled:cursor-not-allowed disabled:opacity-40 ${range === r ? 'border-accent bg-surface-3' : 'border-border hover:bg-surface-2'}`}
            >
              <span className="font-mono text-row font-medium text-text">{t(`symbol.ranges.${r}`)}</span>
              <span data-testid={`coin-range-pct-${r}`} data-change={typeof pct === 'number' ? pct : ''} className={`font-mono text-meta ${DIRECTION_CLASS[dir]}`}>
                {typeof pct === 'number' ? fmt.percent(pct) : '—'}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
