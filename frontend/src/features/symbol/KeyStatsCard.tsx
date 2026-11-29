import { useTranslation } from 'react-i18next';
import type { SymbolInfo, SymbolOverview, Ticker } from '../../shared/api/types';
import { priceDirection } from '../../shared/format';
import { useFormat } from '../../shared/format/useFormat';
import { Card } from '../../shared/ui/Card';

const DIRECTION_CLASS = { up: 'text-up', down: 'text-down', flat: 'text-text-muted' } as const;

/** "Key stats" (AC-COIN-04): CoinGecko fields, 52-week and 24h range, Binance Futures open interest and funding; missing values "—". */
export function KeyStatsCard({ info, ticker, overview }: { info: SymbolInfo; ticker: Ticker | undefined; overview: SymbolOverview | undefined }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const p = info.pricePrecision;
  const dash = '—';
  const o = overview;
  const price = (v: number | null | undefined) => (v === null || v === undefined ? dash : fmt.price(v, p));
  const usd = (v: number | null | undefined) => (v === null || v === undefined ? dash : fmt.usd(v));
  const supply = o && (o.circulatingSupply !== null || o.maxSupply !== null) ? `${o.circulatingSupply === null ? dash : fmt.compact(o.circulatingSupply)} / ${o.maxSupply === null ? dash : fmt.compact(o.maxSupply)}` : dash;

  const rows: { key: string; label: string; value: React.ReactNode }[] = [
    { key: 'marketCap', label: t('symbol.stats.marketCap'), value: usd(o?.marketCapUsd) },
    { key: 'fdv', label: t('symbol.stats.fdv'), value: usd(o?.fdvUsd) },
    { key: 'volQuote', label: t('symbol.stats.volume24h'), value: ticker ? fmt.usd(ticker.quoteVolume) : dash },
    { key: 'supply', label: t('symbol.stats.supply'), value: supply },
    {
      key: 'ath',
      label: t('symbol.stats.ath'),
      value:
        o?.athUsd === null || o?.athUsd === undefined ? (
          dash
        ) : (
          <>
            {fmt.autoPrice(o.athUsd)}
            {o.athChangePct !== null && <span className={`ml-2 ${DIRECTION_CLASS[priceDirection(o.athChangePct)]}`}>{fmt.percent(o.athChangePct)}</span>}
          </>
        ),
    },
    { key: 'high52', label: t('symbol.stats.high52'), value: price(o?.high52w) },
    { key: 'low52', label: t('symbol.stats.low52'), value: price(o?.low52w) },
    { key: 'high24', label: t('symbol.stats.high24'), value: price(ticker?.highPrice) },
    { key: 'low24', label: t('symbol.stats.low24'), value: price(ticker?.lowPrice) },
    { key: 'openInterest', label: t('symbol.stats.openInterest'), value: usd(o?.openInterestUsd) },
    { key: 'funding', label: t('symbol.stats.funding'), value: o?.fundingRate === null || o?.fundingRate === undefined ? dash : fmt.funding(o.fundingRate) },
  ];
  return (
    <Card testId="coin-stats" className="p-5">
      <h2 className="mb-2 text-section font-semibold">{t('symbol.stats.title')}</h2>
      <dl>
        {rows.map((r) => (
          <div key={r.key} className="flex items-center justify-between gap-3 border-b border-border py-2.5 last:border-b-0">
            <dt className="text-body text-text-muted">{r.label}</dt>
            <dd data-testid={`coin-stat-${r.key}`} className="text-right font-mono text-body tabular-nums">
              {r.value}
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
