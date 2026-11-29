import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useFormat } from '../../shared/format/useFormat';
import { Card } from '../../shared/ui/Card';
import { Change } from '../../shared/ui/Change';
import { Pill } from '../../shared/ui/Pill';
import { SourceUnavailable } from '../../shared/ui/SourceUnavailable';
import { UpdatedAt } from '../../shared/ui/UpdatedAt';
import { GlobalChart } from './GlobalChart';
import { useGlobal, useGlobalHistory, type HistoryRange } from './queries';

/**
 * Global market card (AC-OVW-02, AC-OVW-07): total market cap, 24h change, 24h volume (and its change on the markets page)
 * plus the history chart with range pills. Shared by the home page (1D / 1W / 1M) and `/markets/crypto` (adds All).
 */
export function GlobalCard({ ranges, variant }: { ranges: HistoryRange[]; variant: 'home' | 'markets' }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const [range, setRange] = useState<HistoryRange>('1M');
  const global = useGlobal();
  const history = useGlobalHistory(range);
  const g = global.data;
  const points = history.data ?? [];
  const firstMs = points[0]?.t ?? (g ? Date.parse(g.updatedAt) : null);

  return (
    <Card testId="global-card" className="flex min-w-0 flex-col gap-4 p-5">
      {global.isError ? (
        <SourceUnavailable className="min-h-72" />
      ) : (
        <>
          <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
            <div className="flex flex-wrap gap-x-10 gap-y-3">
              <div className="flex flex-col gap-1">
                <span className="text-body text-text-muted">{t('catalog.totalCap')}</span>
                <span className="flex flex-wrap items-baseline gap-3">
                  <span data-testid="global-cap" className="font-mono text-price font-semibold text-text">{g ? fmt.usd(g.totalMarketCapUsd) : '—'}</span>
                  <Change value={g?.marketCapChange24hPct} testId="global-cap-change" className="text-body" />
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-body text-text-muted">{t('catalog.volume24h')}</span>
                <span className="flex flex-wrap items-baseline gap-3">
                  <span data-testid="global-volume" className="font-mono text-price font-semibold text-text">{g ? fmt.usd(g.totalVolumeUsd) : '—'}</span>
                  {variant === 'markets' && g && g.volumeChange24hPct !== null && <Change value={g.volumeChange24hPct} testId="global-volume-change" className="text-body" />}
                </span>
              </div>
            </div>
            <div role="tablist" aria-label={t('catalog.range')} className="flex gap-2">
              {ranges.map((r) => (
                <Pill key={r} testId={`global-range-${r}`} active={range === r} onClick={() => setRange(r)}>
                  {t(`catalog.ranges.${r}`)}
                </Pill>
              ))}
            </div>
          </div>
          <div data-testid="global-chart-area" data-range={range} data-loading={String(history.isFetching)} className="relative h-72 w-full">
            {points.length >= 2 ? (
              <GlobalChart points={points} showVolume={variant === 'markets'} />
            ) : history.isSuccess || history.isError ? (
              <p data-testid="global-collecting" className="flex h-full items-center justify-center text-center text-body text-text-muted">
                {t('catalog.collecting', { date: firstMs === null ? '—' : fmt.date(firstMs) })}
              </p>
            ) : null}
          </div>
          <UpdatedAt source="catalog" />
        </>
      )}
    </Card>
  );
}
