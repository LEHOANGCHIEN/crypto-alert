import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { PairTicker } from '../../../shared/api/types';
import { priceDirection } from '../../../shared/format';
import { useFormat } from '../../../shared/format/useFormat';
import { useSymbols, useTickers } from '../../../shared/market/queries';
import { Card } from '../../../shared/ui/Card';
import { SourceUnavailable } from '../../../shared/ui/SourceUnavailable';
import { useSymbolContext } from '../context';
import { useSymbolPairs } from '../queries';

const DIRECTION_CLASS = { up: 'text-up', down: 'text-down', flat: 'text-text-muted' } as const;
const TH = 'px-3 py-2 text-meta font-medium uppercase text-text-faint';

/** Pairs tab (AC-SYM-07): every spot pair of the same base asset; USDT pairs are live (tickers cache) and link to their page. */
export function SymbolPairsTab() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { symbol } = useSymbolContext();
  const q = useSymbolPairs(symbol);
  const tickers = useTickers();
  const symbols = useSymbols();
  const live = new Map((tickers.data ?? []).map((x) => [x.symbol, x]));
  const precision = new Map((symbols.data ?? []).map((s) => [s.symbol, s.pricePrecision]));

  // USDT pairs: the live tickers cache wins over the 5 s poll, so a tick shows within 2 s like everywhere else.
  const rows: PairTicker[] = (q.data ?? []).map((p) => {
    const tk = p.quoteAsset === 'USDT' ? live.get(p.symbol) : undefined;
    return tk ? { ...p, lastPrice: tk.lastPrice, change24hPct: tk.priceChangePercent, quoteVolume: tk.quoteVolume, quoteVolumeUsdt: tk.quoteVolume } : p;
  });

  return (
    <Card testId="pairs-card" className="overflow-x-auto p-0">
      {q.isError ? (
        <div className="p-5">
          <SourceUnavailable />
        </div>
      ) : !q.data ? (
        <p className="p-5 text-body text-text-muted">{t('common.loading')}</p>
      ) : (
        <table data-testid="pairs-table" className="w-full min-w-xl text-body">
          <thead>
            <tr className="text-left">
              <th className={TH}>{t('symbol.pairs.pair')}</th>
              <th className={`${TH} text-right`}>{t('symbol.pairs.price')}</th>
              <th className={`${TH} text-right`}>{t('symbol.pairs.change')}</th>
              <th className={`${TH} text-right`}>{t('symbol.pairs.volumeQuote')}</th>
              <th className={`${TH} text-right`}>{t('symbol.pairs.volumeUsdt')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.symbol} data-testid={`pairs-row-${p.symbol}`} className="border-t border-border">
                <td className="px-3 py-3 font-medium">
                  {p.quoteAsset === 'USDT' ? (
                    <Link to={`/symbols/${p.symbol}`} data-testid={`pairs-link-${p.symbol}`} className="text-accent hover:underline">
                      {p.symbol}
                    </Link>
                  ) : (
                    <span data-testid={`pairs-name-${p.symbol}`}>{p.symbol}</span>
                  )}
                </td>
                <td data-testid={`pairs-price-${p.symbol}`} className="px-3 py-3 text-right font-mono tabular-nums">
                  {p.quoteAsset === 'USDT' && precision.has(p.symbol) ? fmt.price(p.lastPrice, precision.get(p.symbol)!) : fmt.autoPrice(p.lastPrice)}
                </td>
                <td data-testid={`pairs-change-${p.symbol}`} className={`px-3 py-3 text-right font-mono tabular-nums ${DIRECTION_CLASS[priceDirection(p.change24hPct)]}`}>
                  {fmt.percent(p.change24hPct)}
                </td>
                <td data-testid={`pairs-vol-${p.symbol}`} className="px-3 py-3 text-right font-mono tabular-nums">
                  {fmt.compact(p.quoteVolume)} {p.quoteAsset}
                </td>
                <td data-testid={`pairs-volusdt-${p.symbol}`} className="px-3 py-3 text-right font-mono tabular-nums">
                  {p.quoteVolumeUsdt === null ? '—' : fmt.usd(p.quoteVolumeUsdt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
