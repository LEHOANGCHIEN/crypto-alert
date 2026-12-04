import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../shared/i18n/errorText';
import { Button } from '../../shared/ui/Button';
import { Card } from '../../shared/ui/Card';
import { hasFilters, type NewsFilters } from './lib/filters';
import { NewsItemRow } from './NewsItemRow';
import { useNewsList } from './queries';
import { useNow } from '../../shared/format/useNow';

export const NEWS_PAGE_SIZE = 20;

export function NewsSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <Card testId="news-loading" className="divide-y divide-border">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} aria-hidden="true" className="flex flex-col gap-3 px-4 py-4 sm:px-5">
          <div className="h-4 w-40 skeleton rounded-input bg-surface-2" />
          <div className="h-5 w-3/4 skeleton rounded-input bg-surface-2" />
          <div className="h-4 w-full skeleton rounded-input bg-surface-2" />
        </div>
      ))}
    </Card>
  );
}

/**
 * Articles matching `filters`, newest or most relevant first, with "Load more". `onClear` offers to remove the filters when
 * nothing matches; without it the filters belong to the page (news tab of a coin).
 */
export function NewsList({ filters, onClear }: { filters: NewsFilters; onClear?: () => void }) {
  const { t } = useTranslation();
  const now = useNow();
  const list = useNewsList(filters, NEWS_PAGE_SIZE);
  const filtered = hasFilters(filters);
  const mode = list.data?.pages[0]?.searchMode ?? 'none';
  // A refetched page can repeat an article of the page before it (a new one pushed it down): each is shown once.
  const items = [...new Map((list.data?.pages ?? []).flatMap((p) => p.items).map((i) => [i.id, i])).values()];

  const message = (testId: string, text: string, action?: ReactNode) => (
    <Card testId={testId} className="flex flex-col items-center gap-3 px-4 py-12 text-center">
      <p role="status" className="text-section text-text-muted">
        {text}
      </p>
      {action}
    </Card>
  );
  const clear = onClear && filtered && (
    <Button variant="secondary" data-testid="news-clear" onClick={onClear}>
      {t('news.clear')}
    </Button>
  );

  if (list.isPending) return <NewsSkeleton />;
  if (!list.data) {
    return message(
      'news-error',
      errorText(t, list.error),
      <div className="flex gap-2">
        <Button variant="secondary" onClick={() => void list.refetch()}>
          {t('news.retry')}
        </Button>
        {clear}
      </div>,
    );
  }
  if (items.length === 0) return message('news-empty', t(!filtered ? 'news.empty' : onClear ? 'news.emptyFiltered' : 'news.emptyCoin'), clear);
  return (
    <div className="flex flex-col gap-4">
      {mode !== 'none' && (
        <p role="status" data-testid="news-search-mode" data-mode={mode} className="text-body text-text-muted">
          {t(`news.search.${mode}`)}
        </p>
      )}
      <Card testId="news-list" className="divide-y divide-border">
        {items.map((item) => (
          <NewsItemRow key={item.id} item={item} now={now} />
        ))}
      </Card>
      {list.isFetchNextPageError && (
        <p role="alert" data-testid="news-more-error" className="text-center text-body text-danger">
          {errorText(t, list.error)}
        </p>
      )}
      {list.hasNextPage && (
        <Button variant="secondary" data-testid="news-load-more" aria-busy={list.isFetchingNextPage} disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} className="self-center">
          {t('news.loadMore')}
        </Button>
      )}
    </div>
  );
}
