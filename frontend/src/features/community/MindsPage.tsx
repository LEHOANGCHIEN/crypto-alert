import { useTranslation } from 'react-i18next';
import { Breadcrumb } from '../../shared/ui/Breadcrumb';
import { Button } from '../../shared/ui/Button';
import { FeedBar } from './FeedBar';
import type { Sort } from './lib/feed';
import { MindComposer } from './MindComposer';
import { MindList } from './MindList';
import { Message } from '../../shared/ui/PageState';
import { useFeedState } from './useFeedState';

const SORTS: readonly Sort[] = ['latest', 'following'];

/** `/minds` (AC-COMM-07). */
export function MindsPage() {
  const { t } = useTranslation();
  const { sorts, state, query, go } = useFeedState(SORTS);
  const empty = state.coin ? 'emptyFiltered' : state.sort === 'following' ? 'emptyFollowing' : 'empty';
  return (
    <div data-testid="page-minds" className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-0 sm:px-4">
      <div>
        <Breadcrumb items={[{ label: t('community.minds.title') }]} />
        <p className="text-body text-text-muted">{t('community.minds.subtitle')}</p>
        <h1 className="text-page-title font-extrabold text-text">{t('community.minds.title')}</h1>
      </div>
      <MindComposer symbol={state.coin} />
      <FeedBar sorts={sorts} value={state} onChange={go} />
      <MindList
        query={query}
        empty={
          <Message testId="minds-empty" text={t(`community.minds.${empty}`)}>
            {state.coin && (
              <Button variant="secondary" onClick={() => go({ sort: state.sort })}>
                {t('community.feed.clear')}
              </Button>
            )}
          </Message>
        }
      />
    </div>
  );
}
