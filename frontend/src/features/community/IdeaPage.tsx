import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { NotFoundPage } from '../../app/pages/NotFoundPage';
import { ApiError } from '../../shared/api/http';
import type { Idea } from '../../shared/api/types';
import { parseId, useIdea } from '../../shared/community/queries';
import { useNow } from '../../shared/format/useNow';
import { Breadcrumb } from '../../shared/ui/Breadcrumb';
import { AuthorLine } from './AuthorLine';
import { DirectionBadge } from './DirectionBadge';
import { IdeaImage } from './IdeaImage';
import { LoadError } from './PageState';
import { StatusBanner } from './StatusBanner';
import { SymbolChip } from './SymbolChip';
import { UserText } from './UserText';

/** `/ideas/:id`. An idea that is missing, deleted or hidden from this viewer shows the 404 page. */
export function IdeaPage() {
  const id = parseId(useParams().id);
  const idea = useIdea(id);
  if (id === null || (idea.error instanceof ApiError && idea.error.code === 'IDEA_NOT_FOUND')) return <NotFoundPage />;
  return (
    <div data-testid="page-idea" className="mx-auto w-full max-w-4xl px-0 sm:px-4">
      {idea.data ? (
        <IdeaArticle idea={idea.data} />
      ) : idea.isError ? (
        <LoadError error={idea.error} retry={() => void idea.refetch()} />
      ) : (
        <div data-testid="idea-loading" aria-busy="true" className="flex flex-col gap-4">
          <div className="h-5 w-48 skeleton rounded-input bg-surface-2" />
          <div className="h-10 w-full skeleton rounded-input bg-surface-2" />
          <div className="aspect-video w-full skeleton rounded-site-card bg-surface-2" />
        </div>
      )}
    </div>
  );
}

function IdeaArticle({ idea }: { idea: Idea }) {
  const { t } = useTranslation();
  const now = useNow();
  return (
    <article className="flex flex-col gap-5">
      <div className="flex flex-col gap-4">
        <div>
          <Breadcrumb items={[{ label: t('community.ideas.title'), to: '/ideas' }, { label: idea.symbol }]} />
          <h1 data-testid="idea-title" className="break-words text-site-section font-extrabold text-text">
            {idea.title}
          </h1>
        </div>
        <StatusBanner status={idea.status} />
        <AuthorLine author={idea.author} createdAt={idea.createdAt} editedAt={idea.editedAt} now={now} />
        <div className="flex flex-wrap items-center gap-2">
          <SymbolChip symbol={idea.symbol} />
          <span data-testid="idea-interval" className="font-mono text-meta text-text-muted">
            {idea.interval}
          </span>
          <DirectionBadge direction={idea.direction} />
        </div>
      </div>
      <IdeaImage idea={idea} className="w-full rounded-site-card border border-border" />
      <Link to={`/chart/${idea.symbol}?idea=${idea.id}`} data-testid="idea-open-chart" className="self-start rounded-button bg-accent px-5 py-2.5 text-body font-medium text-bg">
        {t('community.ideas.openChart')}
      </Link>
      <UserText testId="idea-body" text={idea.body} className="max-w-article text-article leading-article text-text" />
    </article>
  );
}
