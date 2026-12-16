import { useTranslation } from 'react-i18next';
import { errorText } from '../../shared/i18n/errorText';
import { Link, useLocation } from 'react-router-dom';
import type { SymbolOverview } from '../../shared/api/types';
import { useAuth } from '../../shared/auth/auth.store';
import { priceDirection } from '../../shared/format';
import { useFormat } from '../../shared/format/useFormat';
import { useSymbols, useTickers } from '../../shared/market/queries';
import { Card } from '../../shared/ui/Card';
import { VoteCard } from '../community';
import { useWatchlist, useWatchlistMutations } from '../watchlist';

const DIRECTION_CLASS = { up: 'text-up', down: 'text-down', flat: 'text-text-muted' } as const;

/** Mini watchlist: own items with live price and 24h % (logged in) or a login prompt with return-to (guest); "+" adds the current pair (F6 rules). */
function WatchlistMini({ symbol }: { symbol: string }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const location = useLocation();
  const authed = useAuth((s) => s.status === 'authenticated');
  const list = useWatchlist();
  const { add } = useWatchlistMutations();
  const tickers = useTickers();
  const symbols = useSymbols();
  const live = new Map((tickers.data ?? []).map((x) => [x.symbol, x]));
  const precision = new Map((symbols.data ?? []).map((s) => [s.symbol, s.pricePrecision]));
  const items = list.data ?? [];
  const has = items.some((i) => i.symbol === symbol);
  return (
    <Card testId="sidebar-watchlist" className="flex flex-col gap-2 p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-section font-semibold">{t('symbol.sidebar.watchlist')}</h2>
        {authed && (
          <button
            type="button"
            data-testid="sidebar-watchlist-add"
            disabled={has}
            aria-label={t('watchlist.star.add', { symbol })}
            onClick={() => add.mutate(symbol)}
            className="flex h-6 w-6 items-center justify-center rounded-input text-section text-text-muted hover:bg-surface-2 disabled:opacity-40"
          >
            +
          </button>
        )}
      </div>
      {!authed ? (
        <div className="flex flex-col gap-2">
          <p data-testid="sidebar-watchlist-guest" className="text-body text-text-muted">
            {t('symbol.sidebar.loginPrompt')}
          </p>
          <Link to="/login" state={{ from: `${location.pathname}${location.search}` }} data-testid="sidebar-watchlist-login" className="self-start rounded-button bg-accent px-3 py-1.5 text-body font-medium text-bg">
            {t('symbol.sidebar.login')}
          </Link>
        </div>
      ) : list.isLoadingError ? (
        <p role="status" data-testid="sidebar-watchlist-error" className="text-body text-text-muted">
          {errorText(t, list.error)}
        </p>
      ) : items.length === 0 ? (
        <p data-testid="sidebar-watchlist-empty" className="text-body text-text-muted">
          {t('watchlist.empty')}
        </p>
      ) : (
        <ul>
          {items.map((i) => {
            const tk = live.get(i.symbol);
            const dir = tk ? priceDirection(tk.priceChangePercent) : 'flat';
            return (
              <li key={i.symbol}>
                <Link to={`/symbols/${i.symbol}`} data-testid={`sidebar-watchlist-row-${i.symbol}`} aria-current={i.symbol === symbol ? 'page' : undefined} className="flex items-center justify-between gap-2 rounded-input px-2 py-2 hover:bg-surface-2 aria-[current=page]:bg-surface-2">
                  <span className="text-body font-medium">{i.symbol}</span>
                  <span className="flex gap-3 font-mono text-body tabular-nums">
                    <span data-testid={`sidebar-watchlist-price-${i.symbol}`}>{tk ? fmt.price(tk.lastPrice, precision.get(i.symbol) ?? 2) : '—'}</span>
                    <span data-testid={`sidebar-watchlist-change-${i.symbol}`} className={DIRECTION_CLASS[dir]}>
                      {tk ? fmt.percent(tk.priceChangePercent) : '—'}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/** "Volume today vs 30-day average": today's quote volume / the mean of the last 30 closed daily candles, both numbers shown. */
function VolumeVsAverage({ overview }: { overview: SymbolOverview | undefined }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const today = overview?.volumeTodayQuote ?? null;
  const avg = overview?.volumeAvg30dQuote ?? null;
  const ratio = today !== null && avg !== null && avg > 0 ? today / avg : null;
  return (
    <Card testId="sidebar-volume" className="flex flex-col gap-2 p-4">
      <h2 className="text-body text-text-muted">{t('symbol.sidebar.volumeTitle')}</h2>
      <div className="h-2 w-full overflow-hidden rounded-full bg-surface-3">
        <div data-testid="sidebar-volume-bar" data-ratio={ratio ?? ''} className="h-full rounded-full bg-accent" style={{ width: `${ratio === null ? 0 : Math.min(100, ratio * 100)}%` }} />
      </div>
      <div className="flex justify-between gap-2 font-mono text-meta text-text-muted">
        <span>
          {t('symbol.sidebar.today')} <span data-testid="sidebar-volume-today" data-value={today ?? ''}>{today === null ? '—' : fmt.usd(today)}</span>
        </span>
        <span>
          {t('symbol.sidebar.average')} <span data-testid="sidebar-volume-avg" data-value={avg ?? ''}>{avg === null ? '—' : fmt.usd(avg)}</span>
        </span>
      </div>
      <p data-testid="sidebar-volume-ratio" className="font-mono text-body text-text">
        {ratio === null ? '—' : `${fmt.decimal(ratio, 2)}×`}
      </p>
    </Card>
  );
}

/** Right sidebar of the symbol page (desktop) / block below the main column (< 1024 px). */
export function SymbolSidebar({ symbol, overview }: { symbol: string; overview: SymbolOverview | undefined }) {
  return (
    <aside data-testid="symbol-sidebar" className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-20 lg:self-start">
      <WatchlistMini symbol={symbol} />
      <VoteCard symbol={symbol} coin={symbol.replace(/USDT$/, '')} />
      <VolumeVsAverage overview={overview} />
    </aside>
  );
}
