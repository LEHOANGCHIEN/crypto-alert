import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { SymbolDerivatives } from '../../shared/api/types';
import { useFormat } from '../../shared/format/useFormat';
import { Card } from '../../shared/ui/Card';
import { SourceUnavailable } from '../../shared/ui/SourceUnavailable';
import { LiquidationBars } from './charts/BarSeries';
import { SeriesLine } from './charts/SeriesLine';
import { formatCountdown, liquidationTotal } from './lib/series';
import { useSymbolDerivatives } from './queries';
import { useCountdown } from './useCountdown';

/** Shown instead of the cards for a pair without a perpetual (overview and tab, AC-SYM-04/05). */
export function NoFutures() {
  const { t } = useTranslation();
  return (
    <p data-testid="deriv-no-futures" className="rounded-site-card border border-border bg-surface p-5 text-body text-text-muted">
      {t('symbol.derivatives.noFutures')}
    </p>
  );
}

function OpenInterestCard({ symbol, d }: { symbol: string; d: SymbolDerivatives }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const left = useCountdown(d.nextFundingTime);
  return (
    <Card testId="deriv-oi-card" className="flex flex-col gap-2 p-5">
      <h3 className="text-section font-semibold">
        <Link to={`/symbols/${symbol}/derivatives`} className="hover:text-accent">
          {t('symbol.derivatives.openInterest')} ›
        </Link>
      </h3>
      <div className="flex flex-wrap items-baseline gap-3">
        <span data-testid="deriv-oi" className="font-mono text-price font-semibold text-text">
          {d.openInterestUsd === null ? '—' : fmt.usd(d.openInterestUsd)}
        </span>
        <span data-testid="deriv-oi-change" className="font-mono text-body text-text-muted">
          {d.oiChange30dPct === null ? '—' : fmt.percent(d.oiChange30dPct)}
        </span>
        <span className="text-meta text-text-faint">{t('symbol.derivatives.days30')}</span>
      </div>
      <SeriesLine points={d.oiHistory} testId="deriv-oi-line" label={t('symbol.derivatives.oi30')} />
      <p className="text-meta text-text-faint">
        {t('symbol.derivatives.currentFunding')} <span data-testid="deriv-funding">{d.fundingRate === null ? '—' : fmt.funding(d.fundingRate)}</span> · {t('symbol.derivatives.nextFunding')}{' '}
        <span data-testid="deriv-countdown" data-next={d.nextFundingTime ?? ''}>
          {left === null ? '—' : formatCountdown(left)}
        </span>
      </p>
    </Card>
  );
}

function LiquidationsCard({ symbol, d }: { symbol: string; d: SymbolDerivatives }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const sum = liquidationTotal(d.liquidations24hHourly);
  return (
    <Card testId="deriv-liq-card" className="flex flex-col gap-2 p-5">
      <h3 className="text-section font-semibold">
        <Link to={`/symbols/${symbol}/derivatives`} className="hover:text-accent">
          {t('symbol.derivatives.liquidations24h')} ›
        </Link>
      </h3>
      <div className="flex flex-wrap items-baseline gap-3">
        <span data-testid="deriv-liq-total" data-value={sum.total} className="font-mono text-price font-semibold text-text">
          {fmt.usd(sum.total)}
        </span>
        <span data-testid="deriv-liq-sampled" className="text-meta text-text-faint">
          ({t('catalog.sampled')})
        </span>
      </div>
      <LiquidationBars points={d.liquidations24hHourly} testId="deriv-liq-bars" label={t('symbol.derivatives.liquidations24h')} bucketLabel={(ts) => fmt.dateTime(ts)} />
      <p className="flex gap-4 text-meta text-text-faint">
        <span data-testid="deriv-liq-long">
          <span aria-hidden="true" className="mr-1 inline-block h-2 w-2 rounded-sm bg-accent" />
          {t('catalog.long')} {fmt.usd(sum.long)}
        </span>
        <span data-testid="deriv-liq-short">
          <span aria-hidden="true" className="mr-1 inline-block h-2 w-2 rounded-sm bg-warning" />
          {t('catalog.short')} {fmt.usd(sum.short)}
        </span>
      </p>
    </Card>
  );
}

/** Overview derivatives cards (AC-SYM-04): open interest and 24h liquidations, or "No futures market for this pair". */
export function DerivativesCards({ symbol }: { symbol: string }) {
  const q = useSymbolDerivatives(symbol);
  if (q.isError) return <SourceUnavailable />;
  if (!q.data) return null;
  if (!q.data.hasPerp) return <NoFutures />;
  return (
    <div data-testid="deriv-cards" className="grid grid-cols-1 gap-6 md:grid-cols-2">
      <OpenInterestCard symbol={symbol} d={q.data} />
      <LiquidationsCard symbol={symbol} d={q.data} />
    </div>
  );
}
