import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { IdeaCard } from '../../shared/api/types';
import { useFormat } from '../../shared/format/useFormat';
import { useNow } from '../../shared/format/useNow';
import { KEEP_SCROLL } from '../../shared/nav/keepScroll';
import { useLastSymbol } from '../../shared/nav/lastSymbol';
import { Breadcrumb } from '../../shared/ui/Breadcrumb';
import { Card } from '../../shared/ui/Card';
import { Pill } from '../../shared/ui/Pill';
import { DirectionBadge } from './DirectionBadge';
import { CommentIcon, HeartIcon } from './icons';
import { IdeaImage } from './IdeaImage';
import { ItemMenu } from './ItemMenu';
import { uniqueItems } from './lib/feed';
import { LoadMore } from './LoadMore';
import { MindList } from './MindList';
import { LoadError, Message } from './PageState';
import { useIdeas } from './queries';
import { StatusBadge } from './StatusBanner';
import { SymbolChip } from './SymbolChip';

const TABS = ['ideas', 'minds'] as const;
const linkClass = 'rounded-button bg-accent px-5 py-2.5 text-body font-medium text-bg';

/** `/me/ideas` and `/me/ideas?tab=minds`: everything the user posted, with its state, to edit or delete. */
export function MyIdeasPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'minds' ? 'minds' : 'ideas';
  return (
    <div data-testid="page-my-ideas" className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-0 sm:px-4">
      <div>
        <Breadcrumb items={[{ label: t('community.mine.title') }]} />
        <p className="text-pretty text-body text-text-muted">{t('community.mine.subtitle')}</p>
        <h1 className="text-page-title font-extrabold text-text">{t('community.mine.title')}</h1>
      </div>
      <div role="tablist" aria-label={t('community.mine.tabsLabel')} className="flex gap-2">
        {TABS.map((id) => (
          <Pill key={id} active={tab === id} testId={`my-tab-${id}`} onClick={() => setParams(id === 'ideas' ? {} : { tab: id }, { state: KEEP_SCROLL })}>
            {t(`community.${id}.title`)}
          </Pill>
        ))}
      </div>
      {tab === 'ideas' ? (
        <MyIdeas />
      ) : (
        <MindList
          badge
          query={{ mine: true }}
          empty={
            <Message testId="my-empty" text={t('community.mine.emptyMinds')}>
              <Link to="/minds" className={linkClass}>
                {t('community.mine.writeMind')}
              </Link>
            </Message>
          }
        />
      )}
    </div>
  );
}

function MyIdeas() {
  const { t } = useTranslation();
  const now = useNow();
  const symbol = useLastSymbol((s) => s.symbol);
  const list = useIdeas({ mine: true });
  const items = uniqueItems(list.data?.pages);
  if (list.isPending) return <div aria-busy="true" className="h-32 skeleton rounded-site-card bg-surface-2" />;
  if (!list.data) return <LoadError error={list.error} retry={() => void list.refetch()} />;
  if (items.length === 0) {
    return (
      <Message testId="my-empty" text={t('community.mine.emptyIdeas')}>
        <Link to={`/chart/${symbol}`} className={linkClass}>
          {t('community.ideas.goChart')}
        </Link>
      </Message>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {items.map((idea) => (
        <MyIdea key={idea.id} idea={idea} now={now} />
      ))}
      <LoadMore list={list} />
    </div>
  );
}

function MyIdea({ idea, now }: { idea: IdeaCard; now: number }) {
  const fmt = useFormat();
  const navigate = useNavigate();
  const created = Date.parse(idea.createdAt);
  const url = `/ideas/${idea.id}`;
  return (
    <Card testId={`my-idea-${idea.id}`} className="flex items-start gap-3 p-3 sm:gap-4 sm:p-4">
      <Link to={url} tabIndex={-1} className="w-24 shrink-0 sm:w-44">
        <IdeaImage idea={idea} lazy className="aspect-video w-full rounded-input border border-border bg-surface-2 object-cover object-right-top" />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Link to={url} data-testid="my-idea-title" className="line-clamp-2 text-balance break-words text-section font-semibold text-text hover:text-accent">
          {idea.title}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={idea.status} />
          <SymbolChip symbol={idea.symbol} />
          <DirectionBadge direction={idea.direction} />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-meta text-text-muted">
          <time dateTime={idea.createdAt} title={fmt.dateTime(created)}>
            {fmt.relativeTime(created, now)}
          </time>
          <span className="flex items-center gap-1 tabular-nums">
            <HeartIcon className="h-4 w-4" />
            {fmt.decimal(idea.likeCount, 0)}
          </span>
          <span className="flex items-center gap-1 tabular-nums">
            <CommentIcon className="h-4 w-4" />
            {fmt.decimal(idea.commentCount, 0)}
          </span>
        </div>
      </div>
      <ItemMenu type="idea" id={idea.id} status={idea.status} canEdit onEdit={() => navigate(url, { state: { edit: true } })} />
    </Card>
  );
}
