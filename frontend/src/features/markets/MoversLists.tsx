import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useSymbols, useTickers } from '../../shared/market/queries';
import { topMovers } from '../../shared/market/movers';
import { Card } from '../../shared/ui/Card';
import { Change } from '../../shared/ui/Change';
import { SectionHeader } from '../../shared/ui/SectionHeader';
import { MOVERS_LIST_COUNT } from './lib';

function MoversList({ kind }: { kind: 'gainers' | 'losers' }) {
  const { t } = useTranslation();
  const symbols = useSymbols();
  const tickers = useTickers();
  const rows = topMovers(tickers.data ?? [], kind, MOVERS_LIST_COUNT).filter((x) => symbols.data?.some((s) => s.symbol === x.symbol));
  return (
    <section data-testid={`markets-${kind}`}>
      <SectionHeader title={t(kind === 'gainers' ? 'markets.gainers' : 'markets.losers')} />
      <Card className="divide-y divide-border">
        {rows.map((tk) => (
          <Link key={tk.symbol} to={`/symbols/${tk.symbol}`} data-testid={`markets-${kind}-row-${tk.symbol}`} className="flex items-center justify-between px-4 py-3 hover:bg-surface-2">
            <span className="text-section font-semibold text-text">{tk.symbol}</span>
            <Change value={tk.priceChangePercent} testId={`markets-${kind}-change-${tk.symbol}`} />
          </Link>
        ))}
      </Card>
    </section>
  );
}

/** "Top gainers" and "Top losers": 5 USDT pairs each from the live tickers (AC-OVW-05). */
export function MoversLists() {
  return (
    <div className="flex flex-col gap-6">
      <MoversList kind="gainers" />
      <MoversList kind="losers" />
    </div>
  );
}
