import type { ReactNode } from 'react';
import { useNow } from '../../shared/format/useNow';
import { uniqueItems, type FeedQuery } from './lib/feed';
import { LoadMore } from './LoadMore';
import { MindItem } from './MindItem';
import { LoadError } from '../../shared/ui/PageState';
import { useMinds } from './queries';

/** Minds, newest first, with "Load more". */
export function MindList({ query, empty, badge }: { query: FeedQuery; empty: ReactNode; badge?: boolean }) {
  const now = useNow();
  const list = useMinds(query);
  const items = uniqueItems(list.data?.pages);
  if (list.isPending) {
    return (
      <div data-testid="minds-loading" aria-busy="true" className="flex flex-col gap-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-36 skeleton rounded-site-card bg-surface-2" />
        ))}
      </div>
    );
  }
  if (!list.data) return <LoadError error={list.error} retry={() => void list.refetch()} />;
  if (items.length === 0) return empty;
  return (
    <div className="flex flex-col gap-6">
      <div data-testid="mind-list" className="flex flex-col gap-4">
        {items.map((mind) => (
          <MindItem key={mind.id} mind={mind} now={now} badge={badge} />
        ))}
      </div>
      <LoadMore list={list} />
    </div>
  );
}
