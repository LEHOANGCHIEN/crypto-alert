import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { IdeaCard, Page } from '../../shared/api/types';
import { useNow } from '../../shared/format/useNow';
import { SectionHeader } from '../../shared/ui/SectionHeader';
import { IdeaCardView } from './IdeaCardView';
import { IDEA_GRID, IdeaGridSkeleton } from './IdeaGrid';
import { useIdeas } from './queries';

type List = { isPending: boolean; data?: { pages: Page<IdeaCard>[] } };
const firstPage = (list: List): IdeaCard[] => list.data?.pages[0]?.items ?? [];

/** A few ideas on another page and the way to all of them. Without ideas the section is hidden. */
function IdeaSection({ testId, title, to, list, cards, className }: { testId: string; title: string; to: string; list: List; cards: number; className?: string }) {
  const { t } = useTranslation();
  const now = useNow();
  const items = firstPage(list);
  if (!list.isPending && items.length === 0) return null;
  return (
    <section data-testid={testId} className={className}>
      <SectionHeader title={title} to={to}>
        <Link to={to} data-testid={`${testId}-all`} className="ml-auto text-body font-medium text-accent hover:underline">
          {t('community.ideas.viewAll')}
        </Link>
      </SectionHeader>
      {list.isPending ? (
        <IdeaGridSkeleton cards={cards} />
      ) : (
        <div className={IDEA_GRID}>
          {items.map((idea) => (
            <IdeaCardView key={idea.id} idea={idea} now={now} />
          ))}
        </div>
      )}
    </section>
  );
}

/** "Latest ideas" of a pair on its overview: 3 cards. */
export function LatestIdeas({ symbol }: { symbol: string }) {
  const { t } = useTranslation();
  return <IdeaSection testId="symbol-ideas" title={t('community.ideas.latest')} to={`/symbols/${symbol}/community`} list={useIdeas({ symbol }, { limit: 3 })} cards={3} />;
}

const HOME_CARDS = 6;

/** "Community ideas" on the home page: the 6 most popular, the latest when no idea of the last 30 days exists (AC-SITE-01). */
export function HomeIdeas({ className }: { className?: string }) {
  const { t } = useTranslation();
  const popular = useIdeas({ sort: 'popular' }, { limit: HOME_CARDS });
  const nonePopular = popular.isSuccess && firstPage(popular).length === 0;
  const latest = useIdeas({}, { limit: HOME_CARDS, enabled: nonePopular });
  return <IdeaSection testId="home-ideas" title={t('community.ideas.homeTitle')} to="/ideas" list={nonePopular ? latest : popular} cards={HOME_CARDS} className={className} />;
}
