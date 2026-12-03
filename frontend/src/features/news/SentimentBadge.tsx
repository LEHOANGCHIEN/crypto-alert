import { useTranslation } from 'react-i18next';
import type { NewsSentiment } from '../../shared/api/types';

/** Sentiment as a word on neutral tokens: green and red stay for price direction (CLAUDE.md). */
export function SentimentBadge({ value }: { value: NewsSentiment }) {
  const { t } = useTranslation();
  const name = t(`news.sentiment.${value}`);
  return (
    <span data-testid="news-sentiment" data-sentiment={value} title={t('news.sentiment.label', { value: name })} className="shrink-0 rounded-chip border border-border px-2 py-0.5 text-meta text-text-muted">
      {name}
    </span>
  );
}
