import { useTranslation } from 'react-i18next';
import { Breadcrumb } from '../../shared/ui/Breadcrumb';
import { Button } from '../../shared/ui/Button';
import { FeedBar } from './FeedBar';
import { IdeaGrid } from './IdeaGrid';
import type { Sort } from './lib/feed';
import { Message } from '../../shared/ui/PageState';
import { PublishIdeaLink } from './PublishIdeaLink';
import { useFeedState } from './useFeedState';

const SORTS: readonly Sort[] = ['latest', 'popular', 'following'];

/** `/ideas` (AC-COMM-04). */
export function IdeasPage() {
  const { t } = useTranslation();
  const { sorts, state, query, go } = useFeedState(SORTS);
  const empty = state.coin ? 'emptyFiltered' : state.sort === 'following' ? 'emptyFollowing' : 'empty';
  return (
    <div data-testid="page-ideas" className="mx-auto flex w-full max-w-site flex-col gap-5 px-0 sm:px-4 lg:px-8">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <Breadcrumb items={[{ label: t('community.ideas.title') }]} />
          <p className="text-body text-text-muted">{t('community.ideas.subtitle')}</p>
          <h1 className="text-page-title font-extrabold text-text">{t('community.ideas.title')}</h1>
        </div>
        <PublishIdeaLink symbol={state.coin} className="self-start md:self-auto" />
      </div>
      <FeedBar sorts={sorts} value={state} onChange={go} />
      <IdeaGrid
        query={query}
        empty={
          <Message testId="ideas-empty" text={t(`community.ideas.${empty}`)}>
            {state.coin && (
              <Button variant="secondary" onClick={() => go({ sort: state.sort })}>
                {t('community.feed.clear')}
              </Button>
            )}
            <PublishIdeaLink symbol={state.coin} testId="ideas-empty-publish" />
          </Message>
        }
      />
    </div>
  );
}
