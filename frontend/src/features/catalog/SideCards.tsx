import { useTranslation } from 'react-i18next';
import { priceDirection } from '../../shared/format';
import { useFormat } from '../../shared/format/useFormat';
import { Card } from '../../shared/ui/Card';
import { Change } from '../../shared/ui/Change';
import { DominanceBar } from '../../shared/ui/DominanceBar';
import { SourceUnavailable } from '../../shared/ui/SourceUnavailable';
import { Sparkline } from '../../shared/ui/Sparkline';
import { UpdatedAt } from '../../shared/ui/UpdatedAt';
import { useDerivatives, useGlobal, useGlobalHistory } from './queries';

/** Stablecoin market cap + 24h change, with its 1-month line from our own snapshots (AC-OVW-03). */
export function StablecoinCard() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const global = useGlobal();
  const history = useGlobalHistory('1M');
  const g = global.data;
  const values = (history.data ?? []).map((p) => p.stablecoinMarketCapUsd).filter((v): v is number => v !== null);
  const first = values[0];
  const last = values[values.length - 1];
  const own = first && last !== undefined ? ((last - first) / first) * 100 : 0;
  return (
    <Card testId="stablecoin-card" className="flex flex-col gap-3 p-5">
      <span className="text-body text-text-muted">{t('catalog.stablecoins')}</span>
      {global.isError ? (
        <SourceUnavailable />
      ) : (
        <>
          <span className="flex flex-wrap items-baseline gap-3">
            <span data-testid="stable-cap" className="font-mono text-price font-semibold text-text">{g?.stablecoinMarketCapUsd != null ? fmt.usd(g.stablecoinMarketCapUsd) : '—'}</span>
            <Change value={g?.stablecoinChange24hPct} testId="stable-change" className="text-body" />
          </span>
          <Sparkline testId="stable-spark" values={values} direction={priceDirection(own)} />
          <UpdatedAt source="catalog" />
        </>
      )}
    </Card>
  );
}

/** BTC / ETH / Others dominance bar (AC-OVW-03, AC-OVW-07). */
export function DominanceCard() {
  const { t } = useTranslation();
  const global = useGlobal();
  return (
    <Card testId="dominance-card" className="flex flex-col gap-4 p-5">
      <span className="text-body text-text-muted">{t('catalog.dominance')}</span>
      {global.isError ? <SourceUnavailable /> : global.data ? <DominanceBar btc={global.data.btcDominance} eth={global.data.ethDominance} /> : null}
    </Card>
  );
}

/** Binance Futures card: open interest, 24h sampled liquidations, average funding, BTC long/short (AC-OVW-03). */
export function DerivativesCard() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const q = useDerivatives();
  const d = q.data;
  const liq = d?.liquidations24h;
  const stat = (id: string, label: string, value: string) => (
    <div className="flex flex-col gap-1">
      <span className="text-meta text-text-faint">{label}</span>
      <span data-testid={`deriv-${id}`} className="font-mono text-section font-semibold text-text">{value}</span>
    </div>
  );
  return (
    <Card testId="derivatives-card" className="flex flex-col gap-4 p-5">
      <span className="text-body text-text-muted">{t('catalog.derivatives')}</span>
      {q.isError ? (
        <SourceUnavailable />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-x-4 gap-y-4">
            {stat('oi', t('catalog.openInterest'), d?.openInterestUsd != null ? fmt.usd(d.openInterestUsd) : '—')}
            <div className="flex flex-col gap-1">
              <span className="text-meta text-text-faint">{t('catalog.liquidations24h')} <span data-testid="deriv-liq-sampled">({t('catalog.sampled')})</span></span>
              <span data-testid="deriv-liq" data-value={liq ? liq.longUsd + liq.shortUsd : ''} className="font-mono text-section font-semibold text-text">
                {liq ? fmt.usd(liq.longUsd + liq.shortUsd) : '—'}
              </span>
              {liq && (
                <span className="font-mono text-meta text-text-muted">
                  <span data-testid="deriv-liq-long">{t('catalog.long')} {fmt.usd(liq.longUsd)}</span> · <span data-testid="deriv-liq-short">{t('catalog.short')} {fmt.usd(liq.shortUsd)}</span>
                </span>
              )}
            </div>
            {stat('funding', t('catalog.funding'), d?.avgFundingRate != null ? fmt.funding(d.avgFundingRate) : '—')}
            {stat('ls', t('catalog.longShort'), d?.longShortRatio.BTCUSDT != null ? fmt.decimal(d.longShortRatio.BTCUSDT, 2) : '—')}
          </div>
          <UpdatedAt source="derivatives" />
        </>
      )}
    </Card>
  );
}
