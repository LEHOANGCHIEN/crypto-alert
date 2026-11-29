import { useTranslation } from 'react-i18next';
import { useFormat } from '../../shared/format/useFormat';
import type { ScreenerRow, SymbolInfo, TechRating } from '../../shared/api/types';
import { Change } from '../../shared/ui/Change';
import { CoinLabel } from '../../shared/ui/CoinLabel';
import { DataTable, type Column } from '../../shared/ui/DataTable';
import { PriceCell } from '../../shared/ui/PriceCell';
import { TAB_COLUMNS, type ColumnId, type SortId, type TabId } from './lib/columns';
import type { Dir } from './lib/state';

const DASH = <span className="font-mono text-text-muted">—</span>;
const RATING_CLASS: Record<TechRating, string> = { STRONG_BUY: 'text-accent', BUY: 'text-accent', NEUTRAL: 'text-text-muted', SELL: 'text-down', STRONG_SELL: 'text-down' };

type Props = { rows: ScreenerRow[]; tab: TabId; sort: SortId; dir: Dir; onSort: (id: SortId) => void; symbols: SymbolInfo[] | undefined; empty: React.ReactNode };

/** The screener table: columns of the active tab (AC-SCR-01), `null` → "—", rating labels translated. */
export function ScreenerTable({ rows, tab, sort, dir, onSort, symbols, empty }: Props) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const precision = new Map((symbols ?? []).map((s) => [s.symbol, s.pricePrecision]));
  const price = (r: ScreenerRow, v: number | null) => (v === null ? DASH : <span className="font-mono text-text">{fmt.price(v, precision.get(r.symbol) ?? 2)}</span>);
  const usd = (v: number | null) => (v === null ? DASH : <span className="font-mono text-text">{fmt.usd(v)}</span>);
  const rating = (id: string, r: ScreenerRow, v: TechRating | null) =>
    v === null ? DASH : (
      <span data-testid={`scr-${id}-${r.symbol}`} data-rating={v} className={`font-medium ${RATING_CLASS[v]}`}>
        {t(`screener.rating.${v}`)}
      </span>
    );

  const defs: Record<ColumnId, Omit<Column<ScreenerRow>, 'id' | 'sortId'>> = {
    coin: { label: t('screener.col.coin'), width: 'minmax(180px, 1.6fr)', render: (r) => <CoinLabel baseAsset={r.baseAsset} name={r.name} symbol={r.symbol} /> },
    price: { label: t('screener.col.price'), align: 'right', render: (r) => <PriceCell testId={`scr-price-${r.symbol}`} price={r.lastPrice} text={fmt.price(r.lastPrice, precision.get(r.symbol) ?? 2)} /> },
    change24h: { label: t('screener.col.change24h'), align: 'right', render: (r) => <Change value={r.change24hPct} testId={`scr-change24h-${r.symbol}`} /> },
    change7d: { label: t('screener.col.change7d'), align: 'right', render: (r) => <Change value={r.change7dPct} testId={`scr-change7d-${r.symbol}`} /> },
    change30d: { label: t('screener.col.change30d'), align: 'right', render: (r) => <Change value={r.change30dPct} testId={`scr-change30d-${r.symbol}`} /> },
    change1y: { label: t('screener.col.change1y'), align: 'right', render: (r) => <Change value={r.change1yPct} testId={`scr-change1y-${r.symbol}`} /> },
    marketCap: { label: t('screener.col.marketCap'), align: 'right', render: (r) => <span data-testid={`scr-marketCap-${r.symbol}`}>{usd(r.marketCapUsd)}</span> },
    volume24h: { label: t('screener.col.volume24h'), align: 'right', render: (r) => <span data-testid={`scr-volume24h-${r.symbol}`}>{usd(r.quoteVolume)}</span> },
    funding: { label: t('screener.col.funding'), align: 'right', render: (r) => (r.fundingRate === null ? DASH : <span data-testid={`scr-funding-${r.symbol}`} className="font-mono text-text">{fmt.funding(r.fundingRate)}</span>) },
    rsi: { label: t('screener.col.rsi'), align: 'right', render: (r) => (r.rsi14 === null ? DASH : <span data-testid={`scr-rsi-${r.symbol}`} className="font-mono text-text">{fmt.decimal(r.rsi14, 2)}</span>) },
    techRating: { label: t('screener.col.techRating'), align: 'right', render: (r) => rating('techRating', r, r.techRating) },
    category: { label: t('screener.col.category'), align: 'right', render: (r) => (r.category === null ? DASH : <span data-testid={`scr-category-${r.symbol}`} className="text-text-muted">{t(`catalog.category.${r.category}`, { defaultValue: r.category })}</span>) },
    high52w: { label: t('screener.col.high52w'), align: 'right', render: (r) => <span data-testid={`scr-high52w-${r.symbol}`}>{price(r, r.high52w)}</span> },
    low52w: { label: t('screener.col.low52w'), align: 'right', render: (r) => <span data-testid={`scr-low52w-${r.symbol}`}>{price(r, r.low52w)}</span> },
    fromHigh52w: { label: t('screener.col.fromHigh52w'), align: 'right', render: (r) => <Change value={r.high52w ? (r.lastPrice / r.high52w - 1) * 100 : null} testId={`scr-fromHigh52w-${r.symbol}`} /> },
    maRating: { label: t('screener.col.maRating'), align: 'right', render: (r) => rating('maRating', r, r.maRating) },
    oscRating: { label: t('screener.col.oscRating'), align: 'right', render: (r) => rating('oscRating', r, r.oscRating) },
    sma50: { label: t('screener.col.sma50'), align: 'right', render: (r) => <span data-testid={`scr-sma50-${r.symbol}`}>{price(r, r.sma50)}</span> },
    sma200: { label: t('screener.col.sma200'), align: 'right', render: (r) => <span data-testid={`scr-sma200-${r.symbol}`}>{price(r, r.sma200)}</span> },
    fdv: { label: t('screener.col.fdv'), align: 'right', render: (r) => <span data-testid={`scr-fdv-${r.symbol}`}>{usd(r.fdvUsd)}</span> },
    circulating: { label: t('screener.col.circulating'), align: 'right', render: (r) => (r.circulatingSupply === null ? DASH : <span data-testid={`scr-circulating-${r.symbol}`} className="font-mono text-text">{fmt.compact(r.circulatingSupply)}</span>) },
    maxSupply: { label: t('screener.col.maxSupply'), align: 'right', render: (r) => (r.maxSupply === null ? DASH : <span data-testid={`scr-maxSupply-${r.symbol}`} className="font-mono text-text">{fmt.compact(r.maxSupply)}</span>) },
    volMcap: { label: t('screener.col.volMcap'), align: 'right', render: (r) => (r.marketCapUsd ? <span data-testid={`scr-volMcap-${r.symbol}`} className="font-mono text-text">{fmt.decimal(r.quoteVolume / r.marketCapUsd, 4)}</span> : DASH) },
    openInterest: { label: t('screener.col.openInterest'), align: 'right', render: (r) => <span data-testid={`scr-openInterest-${r.symbol}`}>{usd(r.openInterestUsd)}</span> },
    liquidations: { label: t('screener.col.liquidations'), align: 'right', render: (r) => <span data-testid={`scr-liquidations-${r.symbol}`}>{usd(r.liquidations24hUsd)}</span> },
  };
  const columns: Column<ScreenerRow>[] = TAB_COLUMNS[tab].map((id) => ({ id, sortId: id, ...defs[id] }));

  return (
    <DataTable
      testId="screener-table"
      columns={columns}
      rows={rows}
      rowKey={(r) => r.symbol}
      rowHref={(r) => `/symbols/${r.symbol}`}
      sort={{ id: sort, dir }}
      onSort={(id) => onSort(id as SortId)}
      empty={empty}
    />
  );
}
