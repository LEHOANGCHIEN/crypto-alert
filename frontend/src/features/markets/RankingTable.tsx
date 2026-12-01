import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { priceDirection } from '../../shared/format';
import { useFormat } from '../../shared/format/useFormat';
import type { CatalogCoin } from '../../shared/api/types';
import { useSymbols, useTickers } from '../../shared/market/queries';
import { Card } from '../../shared/ui/Card';
import { Change } from '../../shared/ui/Change';
import { CoinAvatar } from '../../shared/ui/CoinAvatar';
import { DataTable, type Column } from '../../shared/ui/DataTable';
import { PriceCell } from '../../shared/ui/PriceCell';
import { SectionHeader } from '../../shared/ui/SectionHeader';
import { SourceUnavailable } from '../../shared/ui/SourceUnavailable';
import { Sparkline } from '../../shared/ui/Sparkline';
import { UpdatedAt } from '../../shared/ui/UpdatedAt';
import { useCatalogCoins } from '../catalog/queries';
import { RANKING_COUNT } from './lib';

/** "Top by market cap": first 10 coins of `GET /catalog/coins`; Binance price / 24h live for coins with a pair (AC-OVW-04). */
export function RankingTable() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const coins = useCatalogCoins(RANKING_COUNT);
  const symbols = useSymbols();
  const tickers = useTickers();
  const rows = (coins.data ?? []).slice(0, RANKING_COUNT);

  const live = (c: CatalogCoin) => {
    const ticker = c.binanceSymbol ? tickers.data?.find((x) => x.symbol === c.binanceSymbol) : undefined;
    const info = c.binanceSymbol ? symbols.data?.find((x) => x.symbol === c.binanceSymbol) : undefined;
    return { price: ticker?.lastPrice ?? c.priceUsd, change24h: ticker?.priceChangePercent ?? c.change24hPct, precision: info?.pricePrecision };
  };

  const columns: Column<CatalogCoin>[] = [
    { id: 'rank', label: t('markets.table.rank'), width: '3rem', render: (c) => <span className="font-mono text-text-muted">{c.rank}</span> },
    {
      id: 'coin',
      label: t('markets.table.coin'),
      width: 'minmax(200px, 2fr)',
      render: (c) => (
        <span className="flex min-w-0 items-center gap-3">
          <CoinAvatar baseAsset={c.symbol} />
          <span className="truncate font-semibold text-text">{c.name}</span>
          <span className="text-text-muted">{c.symbol}</span>
        </span>
      ),
    },
    {
      id: 'price',
      label: t('markets.table.price'),
      align: 'right',
      render: (c) => {
        const l = live(c);
        return l.price === null ? <span className="font-mono">—</span> : <PriceCell testId={`rank-price-${c.id}`} price={l.price} text={l.precision !== undefined ? fmt.price(l.price, l.precision) : fmt.autoPrice(l.price)} />;
      },
    },
    { id: 'change24h', label: t('markets.table.change24h'), align: 'right', render: (c) => <Change value={live(c).change24h} testId={`rank-change24h-${c.id}`} /> },
    { id: 'change7d', label: t('markets.table.change7d'), align: 'right', render: (c) => <Change value={c.change7dPct} testId={`rank-change7d-${c.id}`} /> },
    { id: 'marketCap', label: t('markets.table.marketCap'), align: 'right', render: (c) => <span data-testid={`rank-cap-${c.id}`} className="font-mono text-text">{c.marketCapUsd !== null ? fmt.usd(c.marketCapUsd) : '—'}</span> },
    { id: 'volume', label: t('markets.table.volume'), align: 'right', render: (c) => <span data-testid={`rank-volume-${c.id}`} className="font-mono text-text">{c.volume24hUsd !== null ? fmt.usd(c.volume24hUsd) : '—'}</span> },
    {
      id: 'spark',
      label: t('markets.table.spark'),
      width: '8rem',
      render: (c) => {
        const first = c.sparkline7d[0];
        const last = c.sparkline7d[c.sparkline7d.length - 1];
        const own = first && last !== undefined ? ((last - first) / first) * 100 : 0;
        return (
          <span className="w-full">
            <Sparkline testId={`rank-spark-${c.id}`} values={c.sparkline7d} direction={priceDirection(own)} />
          </span>
        );
      },
    },
  ];

  return (
    <section data-testid="ranking" className="min-w-0">
      <SectionHeader title={t('markets.ranking')} />
      {coins.isError ? (
        <Card className="p-4">
          <SourceUnavailable />
        </Card>
      ) : (
        <DataTable
          testId="ranking-table"
          columns={columns}
          rows={rows}
          rowKey={(c) => c.id}
          rowHref={(c) => (c.binanceSymbol ? `/symbols/${c.binanceSymbol}` : null)}
        />
      )}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <Link to="/screener?sort=marketCap&dir=desc" data-testid="ranking-view-all" className="text-body font-medium text-accent hover:underline">
          {t('markets.viewAll')} <span aria-hidden="true">›</span>
        </Link>
        <UpdatedAt source="catalog" />
      </div>
    </section>
  );
}
