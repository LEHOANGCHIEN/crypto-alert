import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { SymbolInfo, SymbolOverview, Ticker } from '../../shared/api/types';
import { useAuth } from '../../shared/auth/auth.store';
import { priceDirection } from '../../shared/format';
import { useFormat } from '../../shared/format/useFormat';
import { Breadcrumb } from '../../shared/ui/Breadcrumb';
import { NewAlertDialog } from '../alerts';
import { coinName } from '../chart';
import { WatchlistButton } from '../watchlist';

const DIRECTION_CLASS = { up: 'text-up', down: 'text-down', flat: 'text-text-muted' } as const;

/** Symbol page header (AC-COIN-01, 03-symbol-overview.png): breadcrumb, avatar + rank badge, names, price, change, actions. */
export function SymbolHeader({ symbol, info, ticker, overview }: { symbol: string; info: SymbolInfo; ticker: Ticker | undefined; overview: SymbolOverview | undefined }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const navigate = useNavigate();
  const location = useLocation();
  const authed = useAuth((s) => s.status === 'authenticated');
  const [alertOpen, setAlertOpen] = useState(false);
  const dir = ticker ? priceDirection(ticker.priceChangePercent) : 'flat';
  const cls = DIRECTION_CLASS[dir];
  const p = info.pricePrecision;
  const name = overview?.name ?? coinName(info.baseAsset) ?? info.baseAsset;
  const rank = overview?.rank ?? null;
  const dash = '—';

  const createAlert = () => {
    // Guests go to /login and come back afterwards (return-to, like every protected action).
    if (!authed) return navigate('/login', { state: { from: `${location.pathname}${location.search}` } });
    setAlertOpen(true);
  };

  return (
    <header data-testid="coin-header" className="flex flex-col gap-4">
      <Breadcrumb items={[{ label: t('symbol.breadcrumbMarkets'), to: '/markets/crypto' }, { label: t('symbol.breadcrumbCrypto'), to: '/markets/crypto' }, { label: name }]} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-4">
          <span className="relative shrink-0">
            <span data-testid="coin-avatar" aria-hidden="true" className="flex h-16 w-16 items-center justify-center rounded-full bg-surface-3 text-page font-semibold">
              {info.baseAsset.slice(0, 1)}
            </span>
            {rank !== null && (
              <span data-testid="coin-rank" className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-chip border border-border bg-surface px-1.5 font-mono text-meta font-semibold text-text">
                #{rank}
              </span>
            )}
          </span>
          <div className="flex flex-col gap-1">
            <h1 data-testid="coin-name" className="text-page font-semibold leading-tight">
              {name}
            </h1>
            <p data-testid="coin-pair" className="text-body text-text-muted">
              {`${t('symbol.pairLine', { symbol })} · `}
              <span aria-hidden="true" className="mr-1 inline-block h-2 w-2 rounded-full bg-accent" />
              {t('symbol.trading')}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <WatchlistButton symbol={symbol} testId={`coin-star-${symbol}`} />
          <button type="button" data-testid="coin-create-alert" onClick={createAlert} className="h-9 rounded-button border border-border bg-surface-2 px-4 text-body font-medium text-text hover:bg-surface-3">
            {t('symbol.createAlert')}
          </button>
          <Link to={`/chart/${symbol}`} data-testid="coin-open-chart" className="h-9 rounded-button bg-accent px-4 text-body font-medium leading-9 text-bg hover:opacity-90">
            {t('symbol.openChart')} ↗
          </Link>
        </div>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span data-testid="coin-price" className="font-mono text-coin-price font-semibold leading-none text-text">
          {ticker ? fmt.price(ticker.lastPrice, p) : dash}
        </span>
        <span data-testid="coin-quote" className="text-section text-text-muted">
          {info.quoteAsset}
        </span>
        <span className={`flex gap-3 font-mono text-section ${cls}`}>
          <span data-testid="coin-change-abs">{ticker ? fmt.signedPrice(ticker.lastPrice - ticker.openPrice, p) : dash}</span>
          <span data-testid="coin-change">{ticker ? fmt.percent(ticker.priceChangePercent) : dash}</span>
        </span>
      </div>
      <p data-testid="coin-updated" className="text-body text-text-faint">
        {ticker ? t('coin.updatedAt', { time: fmt.time(ticker.eventTime), zone: fmt.gmtOffset(ticker.eventTime) }) : dash}
      </p>
      {alertOpen && <NewAlertDialog defaultSymbol={symbol} onClose={() => setAlertOpen(false)} />}
    </header>
  );
}
