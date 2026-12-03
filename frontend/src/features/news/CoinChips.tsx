import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { NewsItem } from '../../shared/api/types';

/** Coins an article is about; each chip opens the symbol page. */
export function CoinChips({ coins }: { coins: NewsItem['coins'] }) {
  const { t } = useTranslation();
  if (coins.length === 0) return null;
  return (
    <ul data-testid="news-coins" aria-label={t('news.coins')} className="flex flex-wrap gap-2">
      {coins.map((c) => (
        <li key={c.symbol}>
          <Link
            to={`/symbols/${c.symbol}`}
            data-testid={`news-coin-${c.symbol}`}
            title={c.name}
            className="inline-flex h-7 items-center rounded-chip border border-border px-2 text-meta font-medium text-text hover:bg-surface-2"
          >
            {c.symbol.replace(/USDT$/, '')}
          </Link>
        </li>
      ))}
    </ul>
  );
}
