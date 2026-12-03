import { Link } from 'react-router-dom';
import type { NewsItem } from '../../shared/api/types';
import { useFormat } from '../../shared/format/useFormat';
import { AiLabel } from './AiLabel';
import { CoinChips } from './CoinChips';
import { newsText } from './lib/text';
import { SentimentBadge } from './SentimentBadge';

type Props = { item: NewsItem & { sourceSummary?: string }; now: number; /** Only source, time and headline (related news). */ compact?: boolean; heading?: 'h2' | 'h3' };

/** One article of a news list (AC-NEWS-01). Every text is rendered as text. */
export function NewsItemRow({ item, now, compact = false, heading: Heading = 'h2' }: Props) {
  const fmt = useFormat();
  const text = newsText(item, fmt.locale);
  const at = Date.parse(item.publishedAt);
  return (
    <article data-testid={`news-item-${item.id}`} data-source={item.source} data-published={item.publishedAt} className="flex flex-col gap-2 px-4 py-4 normal-nums sm:px-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-meta text-text-muted">
          <span data-testid="news-source">{item.sourceName}</span>
          <span aria-hidden="true"> · </span>
          <time data-testid="news-time" dateTime={item.publishedAt} title={fmt.dateTime(at)}>
            {fmt.relativeTime(at, now)}
          </time>
        </p>
        {!compact && item.sentiment && <SentimentBadge value={item.sentiment} />}
      </div>
      <div className="max-w-3xl">
        <Heading className={compact ? 'text-body font-medium text-text' : 'text-pair font-semibold text-text'}>
          <Link to={`/news/${item.id}`} data-testid="news-headline" lang={text.originalTitle === null ? 'en' : 'vi'} className="break-words hover:text-accent">
            {text.headline}
          </Link>
        </Heading>
        {!compact && text.originalTitle !== null && (
          <p data-testid="news-original-title" lang="en" className="mt-1 break-words text-meta text-text-muted">
            {text.originalTitle}
          </p>
        )}
      </div>
      {!compact && text.summary !== null && (
        <p data-testid="news-summary" lang={text.isAi ? undefined : 'en'} className="line-clamp-3 max-w-3xl break-words text-body leading-relaxed text-text-muted">
          {text.isAi && <AiLabel />}
          <span data-testid="news-summary-text">{text.summary}</span>
        </p>
      )}
      {!compact && <CoinChips coins={item.coins} />}
    </article>
  );
}
