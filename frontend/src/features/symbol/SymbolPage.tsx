import { useTranslation } from 'react-i18next';
import { Link, Navigate, Outlet, useLocation, useParams } from 'react-router-dom';
import { useSymbols, useTickers } from '../../shared/market/queries';
import { LoadError } from '../../shared/ui/PageState';
import { useLiveTickers } from '../../shared/market/useLiveMarket';
import { useConnection } from '../../shared/socket/connection.store';
import type { SymbolContext } from './context';
import { SymbolHeader } from './SymbolHeader';
import { SymbolSidebar } from './SymbolSidebar';
import { SymbolTabs } from './SymbolTabs';
import { useSymbolOverview } from './queries';

/**
 * `/symbols/:symbol[/tab]` — shell of the symbol page (AC-COIN-01): header, tabs and the active tab. Public.
 * `/symbols/ethusdt` → `/symbols/ETHUSDT`; an unknown pair shows the translated "Pair not found".
 */
export function SymbolPage() {
  const { t } = useTranslation();
  const { symbol = '' } = useParams();
  const location = useLocation();
  const symbols = useSymbols();
  const tickers = useTickers();
  const live = useConnection((s) => s.tickersLive);
  useLiveTickers();
  const upper = symbol.toUpperCase();
  const info = symbols.data?.find((s) => s.symbol === upper);
  const overview = useSymbolOverview(upper, info !== undefined);

  if (symbol !== upper) return <Navigate to={`${location.pathname.replace(symbol, upper)}${location.search}`} replace />;

  if (symbols.isPending) {
    return (
      <p data-testid="coin-page" data-live={String(live)} className="text-body text-text-muted">
        {t('common.loading')}
      </p>
    );
  }
  // "Pair not found" only when the list of pairs really arrived without it.
  if (symbols.isLoadingError) {
    return (
      <div data-testid="coin-page" data-live={String(live)}>
        <LoadError error={symbols.error} retry={() => void symbols.refetch()} />
      </div>
    );
  }
  if (!info) {
    return (
      <div data-testid="coin-page" data-live={String(live)} className="mx-auto flex max-w-md flex-col items-center gap-3 p-8 text-center">
        <div data-testid="coin-not-found" className="flex flex-col items-center gap-3">
          <h1 className="text-page font-semibold">{t('coin.notFound.title')}</h1>
          <p className="text-body text-text-muted">{t('coin.notFound.description')}</p>
          <Link to="/symbols/BTCUSDT" data-testid="coin-not-found-link" className="h-8 rounded-button bg-accent px-4 text-body font-medium leading-8 text-bg">
            {t('coin.notFound.link')}
          </Link>
        </div>
      </div>
    );
  }

  const ticker = tickers.data?.find((x) => x.symbol === upper);
  const context: SymbolContext = { symbol: upper, info, ticker, overview: overview.data };
  return (
    <div data-testid="coin-page" data-live={String(live)} className="mx-auto grid w-full max-w-screen-2xl grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex min-w-0 flex-col gap-6">
        <SymbolHeader symbol={upper} info={info} ticker={ticker} overview={overview.data} />
        <SymbolTabs symbol={upper} />
        <Outlet context={context} />
      </div>
      <SymbolSidebar symbol={upper} overview={overview.data} />
    </div>
  );
}
