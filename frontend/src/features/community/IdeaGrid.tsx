import type { ReactNode } from 'react';
import { useNow } from '../../shared/format/useNow';
import { Card } from '../../shared/ui/Card';
import { IdeaCardView } from './IdeaCardView';
import { uniqueItems, type FeedQuery } from './lib/feed';
import { LoadMore } from './LoadMore';
import { LoadError } from '../../shared/ui/PageState';
import { useIdeas } from './queries';

/** 3 / 2 / 1 columns. */
export const IDEA_GRID = 'grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3';

export function IdeaGridSkeleton({ cards = 6 }: { cards?: number }) {
  return (
    <div data-testid="ideas-loading" aria-busy="true" className={IDEA_GRID}>
      {Array.from({ length: cards }, (_, i) => (
        <Card key={i} className="flex flex-col overflow-hidden">
          <div className="aspect-video w-full skeleton bg-surface-2" />
          <div className="flex flex-col gap-3 p-4">
            <div className="h-5 w-3/4 skeleton rounded-input bg-surface-2" />
            <div className="h-4 w-1/2 skeleton rounded-input bg-surface-2" />
          </div>
        </Card>
      ))}
    </div>
  );
}

/** Cards of ideas, 3 / 2 / 1 columns, with "Load more". */
export function IdeaGrid({ query, empty }: { query: FeedQuery; empty: ReactNode }) {
  const now = useNow();
  const list = useIdeas(query);
  const items = uniqueItems(list.data?.pages);
  if (list.isPending) return <IdeaGridSkeleton />;
  if (!list.data) return <LoadError error={list.error} retry={() => void list.refetch()} />;
  if (items.length === 0) return empty;
  return (
    <div className="flex flex-col gap-6">
      <div data-testid="idea-grid" className={IDEA_GRID}>
        {items.map((idea) => (
          <IdeaCardView key={idea.id} idea={idea} now={now} />
        ))}
      </div>
      <LoadMore list={list} />
    </div>
  );
}
