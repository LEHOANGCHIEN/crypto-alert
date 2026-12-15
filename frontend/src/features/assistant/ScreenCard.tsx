import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { ScreenAction } from '../../shared/api/types';
import { useFormat } from '../../shared/format/useFormat';
import { Change } from '../../shared/ui/Change';
import { screenPath } from './lib/screenPath';

/** The market-cap cells: hidden on phones (viewport < 480 px). */
const CAP_CELL = 'hidden min-[480px]:table-cell';

/**
 * The result of `screen_coins`: up to 10 rows from our screener and a link to the same filter on /screener.
 * The RSI column is always shown. Below 480 px of viewport the market-cap column is left out so the table never scrolls sideways (owner, design gate 2026-12-05).
 */
export function ScreenCard({ action, dataAt }: { action: ScreenAction; dataAt: string | null }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const rows = action.rows.slice(0, 10);
  const title = rows.length < action.total ? t('assistant.screen.totalShown', { count: action.total, shown: rows.length }) : t('assistant.screen.total', { count: action.total });
  return (
    <section data-testid="assistant-screen-card" className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4">
      <p data-testid="assistant-screen-title" className="text-body font-semibold text-text">
        {title}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-meta">
          <thead>
            <tr className="text-left text-text-faint">
              <th scope="col" className="py-1 pr-2 font-medium">{t('assistant.screen.coin')}</th>
              <th scope="col" className="py-1 pr-2 text-right font-medium">{t('assistant.screen.price')}</th>
              <th scope="col" className="py-1 pr-2 text-right font-medium">{t('assistant.screen.change')}</th>
              <th scope="col" data-testid="assistant-screen-rsi" className="py-1 pr-2 text-right font-medium">{t('assistant.screen.rsi')}</th>
              <th scope="col" data-testid="assistant-screen-cap" className={`${CAP_CELL} py-1 text-right font-medium`}>
                {t('assistant.screen.cap')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.symbol} data-testid="assistant-screen-row" data-symbol={r.symbol} className="border-t border-border">
                <td className="py-1 pr-2">
                  <Link to={`/symbols/${r.symbol}`} className="font-semibold text-text hover:underline">
                    {r.symbol}
                  </Link>
                </td>
                <td className="whitespace-nowrap py-1 pr-2 text-right font-mono text-text">{fmt.autoPrice(r.lastPrice)}</td>
                <td className="py-1 pr-2 text-right">
                  <Change value={r.change24hPct} />
                </td>
                <td data-testid="assistant-screen-rsi-cell" className="whitespace-nowrap py-1 pr-2 text-right font-mono text-text-muted">{r.rsi14 === null ? '—' : fmt.decimal(r.rsi14, 1)}</td>
                <td className={`${CAP_CELL} whitespace-nowrap py-1 text-right font-mono text-text-muted`}>{r.marketCapUsd === null ? '—' : fmt.usd(r.marketCapUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-meta">
        {dataAt && <span className="text-text-faint">{t('assistant.screen.dataAt', { time: fmt.clock(Date.parse(dataAt)) })}</span>}
        <Link to={screenPath(action)} data-testid="assistant-screen-open" className="text-accent hover:underline">
          {t('assistant.screen.open')}
        </Link>
      </div>
    </section>
  );
}
