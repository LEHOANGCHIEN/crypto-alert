import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { SymbolInfo, Ticker, WatchlistItem } from '../../shared/api/types';
import { useFormat } from '../../shared/format/useFormat';
import { LoadError } from '../../shared/ui/PageState';
import { useSymbols, useTickers } from '../../shared/market/queries';
import { useLiveTickers } from '../../shared/market/useLiveMarket';
import { useConnection } from '../../shared/socket/connection.store';
import { Breadcrumb } from '../../shared/ui/Breadcrumb';
import { Card } from '../../shared/ui/Card';
import { Change } from '../../shared/ui/Change';
import { CoinAvatar } from '../../shared/ui/CoinAvatar';
import { DataTable, type Column } from '../../shared/ui/DataTable';
import { PriceCell } from '../../shared/ui/PriceCell';
import { useWatchlist, useWatchlistMutations } from './useWatchlist';

type Row = { item: WatchlistItem; info?: SymbolInfo; ticker?: Ticker };

/** `/watchlist` (protected, AC-WL-08): the user's watchlist as a live table. Same data and live path as the market list (AC-MKT-03). */
export function WatchlistPage() {
  const { t } = useTranslation();
  const fmt = useFormat();
  useLiveTickers();
  const live = useConnection((s) => s.tickersLive);
  const list = useWatchlist();
  const symbols = useSymbols();
  const tickers = useTickers();
  const { remove } = useWatchlistMutations();

  const rows: Row[] = (list.data ?? []).map((item) => ({
    item,
    info: symbols.data?.find((s) => s.symbol === item.symbol),
    ticker: tickers.data?.find((x) => x.symbol === item.symbol),
  }));

  const columns: Column<Row>[] = [
    {
      id: 'pair',
      label: t('watchlistPage.pair'),
      width: 'minmax(180px, 2fr)',
      render: ({ item, info }) => (
        <Link to={`/symbols/${item.symbol}`} data-testid={`wlpage-link-${item.symbol}`} className="flex min-w-0 items-center gap-3 hover:underline">
          <CoinAvatar baseAsset={info?.baseAsset ?? item.symbol} />
          <span className="truncate font-semibold text-text">{info?.baseAsset ?? item.symbol}</span>
          {info && <span className="text-text-faint">/{info.quoteAsset}</span>}
        </Link>
      ),
    },
    {
      id: 'price',
      label: t('watchlistPage.price'),
      align: 'right',
      render: ({ item, info, ticker }) =>
        ticker && info ? <PriceCell testId={`wlpage-price-${item.symbol}`} price={ticker.lastPrice} text={fmt.price(ticker.lastPrice, info.pricePrecision)} /> : <span className="font-mono text-text-muted">—</span>,
    },
    { id: 'change', label: t('watchlistPage.change'), align: 'right', render: ({ item, ticker }) => <Change value={ticker?.priceChangePercent} testId={`wlpage-change-${item.symbol}`} /> },
    {
      id: 'volume',
      label: t('watchlistPage.volume'),
      align: 'right',
      render: ({ item, ticker }) => (
        <span data-testid={`wlpage-volume-${item.symbol}`} className="font-mono text-text">
          {ticker ? fmt.usd(ticker.quoteVolume) : '—'}
        </span>
      ),
    },
    {
      id: 'star',
      label: '',
      width: '4rem',
      align: 'right',
      render: ({ item }) => (
        <button
          type="button"
          data-testid={`wlpage-star-${item.symbol}`}
          aria-pressed="true"
          aria-label={t('watchlist.star.remove', { symbol: item.symbol })}
          onClick={() => remove.mutate(item.symbol)}
          className="flex h-8 w-8 items-center justify-center rounded-input text-section text-warning hover:bg-surface-2"
        >
          <span aria-hidden="true">{'★'}</span>
        </button>
      ),
    },
  ];

  return (
    <div data-testid="page-watchlist" data-live={String(live)} className="mx-auto flex w-full max-w-site flex-col gap-6 px-0 sm:px-4 lg:px-8">
      <div>
        <Breadcrumb items={[{ label: t('watchlistPage.title') }]} />
        <h1 className="text-page-title font-extrabold text-text">{t('watchlistPage.title')}</h1>
      </div>
      {list.isLoadingError ? (
        <LoadError error={list.error} retry={() => void list.refetch()} />
      ) : list.isPending ? (
        <div data-testid="wlpage-loading" aria-busy="true" className="flex flex-col gap-1">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="h-row skeleton rounded-input bg-surface-2" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <Card testId="wlpage-empty" className="flex flex-col items-start gap-3 p-6">
          <p className="text-body text-text-muted">{t('watchlistPage.empty')}</p>
          <Link to="/markets/crypto" data-testid="wlpage-empty-link" className="text-body font-medium text-accent hover:underline">
            {t('watchlistPage.emptyLink')}
          </Link>
        </Card>
      ) : (
        <DataTable testId="wlpage" columns={columns} rows={rows} rowKey={(r) => r.item.symbol} />
      )}
    </div>
  );
}
