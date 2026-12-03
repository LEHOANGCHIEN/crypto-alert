import { Link } from 'react-router-dom';
import { useFormat } from '../../shared/format/useFormat';
import { coinName } from '../../shared/market/coin-names';
import { useSymbols, useTickers } from '../../shared/market/queries';
import { Change } from '../../shared/ui/Change';
import { CoinAvatar } from '../../shared/ui/CoinAvatar';
import { PriceCell } from '../../shared/ui/PriceCell';
import { CHIP_SYMBOLS } from './lib';

/** Four summary chips (BTC, ETH, BNB, XRP; missing pairs skipped): avatar, name, live price and 24h change (AC-OVW-01). */
export function SummaryChips() {
  const fmt = useFormat();
  const symbols = useSymbols();
  const tickers = useTickers();
  const chips = CHIP_SYMBOLS.flatMap((s) => {
    const info = symbols.data?.find((x) => x.symbol === s);
    const ticker = tickers.data?.find((x) => x.symbol === s);
    return info && ticker ? [{ info, ticker }] : [];
  });
  return (
    <div data-testid="markets-chips" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {chips.map(({ info, ticker }) => (
        <Link
          key={info.symbol}
          to={`/symbols/${info.symbol}`}
          data-testid={`markets-chip-${info.symbol}`}
          className="flex items-center gap-3 rounded-site-card border border-border bg-surface px-4 py-3 hover:bg-surface-2"
        >
          <CoinAvatar baseAsset={info.baseAsset} size="lg" />
          <span className="min-w-0 flex-1 truncate text-section font-semibold text-text">{coinName(info.baseAsset) ?? info.baseAsset}</span>
          <PriceCell testId={`markets-chip-price-${info.symbol}`} price={ticker.lastPrice} text={fmt.price(ticker.lastPrice, info.pricePrecision)} />
          <Change value={ticker.priceChangePercent} testId={`markets-chip-change-${info.symbol}`} />
        </Link>
      ))}
    </div>
  );
}
