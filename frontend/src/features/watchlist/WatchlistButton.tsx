import { useTranslation } from 'react-i18next';
import { useAuth } from '../../shared/auth/auth.store';
import { useWatchlistPrompt } from './loginPrompt.store';
import { useWatchlist, useWatchlistMutations } from './useWatchlist';

/** Labelled watchlist toggle (symbol page header, F6 rules like `StarButton`): guests get the login prompt and nothing is saved. */
export function WatchlistButton({ symbol, testId }: { symbol: string; testId?: string }) {
  const { t } = useTranslation();
  const authed = useAuth((s) => s.status === 'authenticated');
  const showPrompt = useWatchlistPrompt((s) => s.show);
  const list = useWatchlist();
  const { add, remove } = useWatchlistMutations();
  const filled = authed && Boolean(list.data?.some((i) => i.symbol === symbol));
  return (
    <button
      type="button"
      data-testid={testId ?? `watchlist-button-${symbol}`}
      aria-pressed={filled}
      aria-label={t(filled ? 'watchlist.star.remove' : 'watchlist.star.add', { symbol })}
      onClick={() => {
        if (!authed) return showPrompt();
        (filled ? remove : add).mutate(symbol);
      }}
      className="flex h-9 items-center gap-2 rounded-button border border-border bg-surface-2 px-4 text-body font-medium text-text hover:bg-surface-3"
    >
      <span aria-hidden="true" className={filled ? 'text-warning' : 'text-text-muted'}>
        {filled ? '★' : '☆'}
      </span>
      {t('symbol.watchlist')}
    </button>
  );
}
