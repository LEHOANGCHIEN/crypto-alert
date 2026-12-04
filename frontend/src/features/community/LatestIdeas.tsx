import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useNow } from '../../shared/format/useNow';
import { SectionHeader } from '../../shared/ui/SectionHeader';
import { IdeaCardView } from './IdeaCardView';
import { IdeaGridSkeleton } from './IdeaGrid';
import { useIdeas } from './queries';

/** "Latest ideas" of a pair on its overview: 3 cards and the way to all of them. Without ideas the section is hidden. */
export function LatestIdeas({ symbol }: { symbol: string }) {
  const { t } = useTranslation();
  const now = useNow();
  const list = useIdeas({ symbol }, 3);
  const items = list.data?.pages[0]?.items ?? [];
  const to = `/symbols/${symbol}/community`;
  if (!list.isPending && items.length === 0) return null;
  return (
    <section data-testid="symbol-ideas">
      <SectionHeader title={t('community.ideas.latest')} to={to}>
        <Link to={to} data-testid="symbol-ideas-all" className="ml-auto text-body font-medium text-accent hover:underline">
          {t('community.ideas.viewAll')}
        </Link>
      </SectionHeader>
      {list.isPending ? (
        <IdeaGridSkeleton cards={3} />
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {items.map((idea) => (
            <IdeaCardView key={idea.id} idea={idea} now={now} />
          ))}
        </div>
      )}
    </section>
  );
}
