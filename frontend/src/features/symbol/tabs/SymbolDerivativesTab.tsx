import { useTranslation } from 'react-i18next';
import type { ReactNode } from 'react';
import { useFormat } from '../../../shared/format/useFormat';
import { Card } from '../../../shared/ui/Card';
import { SourceUnavailable } from '../../../shared/ui/SourceUnavailable';
import { LiquidationBars, SignBars } from '../charts/BarSeries';
import { SeriesLine } from '../charts/SeriesLine';
import { useSymbolContext } from '../context';
import { NoFutures } from '../DerivativesCards';
import { useSymbolDerivatives } from '../queries';

function ChartCard({ id, title, last, children }: { id: string; title: string; last?: string; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <Card testId={`deriv-chart-${id}`} className="flex flex-col gap-2 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-section font-semibold">{title}</h2>
        {last && (
          <span data-testid={`deriv-chart-${id}-last`} className="font-mono text-body text-text">
            {last}
          </span>
        )}
      </div>
      {children}
      <p className="text-meta text-text-faint">{t('symbol.derivatives.source')}</p>
    </Card>
  );
}

/** Derivatives tab (AC-SYM-05): open interest, funding, long/short ratio over 30 days and liquidations over 7 days. */
export function SymbolDerivativesTab() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { symbol } = useSymbolContext();
  const q = useSymbolDerivatives(symbol);
  if (q.isError) return <SourceUnavailable />;
  if (!q.data) return <p className="text-body text-text-muted">{t('common.loading')}</p>;
  const d = q.data;
  if (!d.hasPerp) return <NoFutures />;
  const lastOf = (xs: { value: number }[], f: (v: number) => string) => (xs.length > 0 ? f(xs[xs.length - 1].value) : undefined);
  return (
    <div data-testid="deriv-tab" className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <ChartCard id="oi" title={t('symbol.derivatives.oi30')} last={lastOf(d.oiHistory, fmt.usd)}>
        <SeriesLine points={d.oiHistory} testId="deriv-oi-chart" label={t('symbol.derivatives.oi30')} height="h-32" />
      </ChartCard>
      <ChartCard id="funding" title={t('symbol.derivatives.funding30')} last={lastOf(d.fundingHistory, fmt.funding)}>
        <SignBars points={d.fundingHistory} testId="deriv-funding-chart" label={t('symbol.derivatives.funding30')} />
      </ChartCard>
      <ChartCard id="ratio" title={t('symbol.derivatives.ratio30')} last={lastOf(d.longShortHistory, (v) => fmt.decimal(v, 2))}>
        <SeriesLine points={d.longShortHistory} testId="deriv-ratio-chart" label={t('symbol.derivatives.ratio30')} height="h-32" />
      </ChartCard>
      <ChartCard id="liq" title={t('symbol.derivatives.liq7')}>
        <LiquidationBars points={d.liquidations7dDaily} testId="deriv-liq-chart" label={t('symbol.derivatives.liq7')} bucketLabel={(ts) => fmt.date(ts)} />
        <p className="flex gap-4 text-meta text-text-faint">
          <span>
            <span aria-hidden="true" className="mr-1 inline-block h-2 w-2 rounded-sm bg-accent" />
            {t('catalog.long')}
          </span>
          <span>
            <span aria-hidden="true" className="mr-1 inline-block h-2 w-2 rounded-sm bg-warning" />
            {t('catalog.short')}
          </span>
          <span>({t('catalog.sampled')})</span>
        </p>
      </ChartCard>
    </div>
  );
}
