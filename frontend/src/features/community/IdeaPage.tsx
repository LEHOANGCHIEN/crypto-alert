import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { NotFoundPage } from '../../app/pages/NotFoundPage';
import { ApiError, request } from '../../shared/api/http';
import type { Idea } from '../../shared/api/types';
import { parseId, useIdea } from '../../shared/community/queries';
import { useNow } from '../../shared/format/useNow';
import { errorText } from '../../shared/i18n/errorText';
import { Breadcrumb } from '../../shared/ui/Breadcrumb';
import { Button } from '../../shared/ui/Button';
import { toast } from '../../shared/ui/toast';
import { useForm } from '../../shared/ui/useForm';
import { AuthorLine } from './AuthorLine';
import { Comments } from './Comments';
import { DirectionBadge } from './DirectionBadge';
import { FollowButton } from './FollowButton';
import { IdeaFields, validateIdea, type IdeaValues } from './IdeaFields';
import { IdeaImage } from './IdeaImage';
import { ItemMenu } from './ItemMenu';
import { LikeButton } from './LikeButton';
import { LoadError } from '../../shared/ui/PageState';
import { refreshCommunity } from './queries';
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
        <IdeaArticle key={id} idea={idea.data} />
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
  const navigate = useNavigate();
  // "Edit" on `/me/ideas` opens the page in this state.
  const [editing, setEditing] = useState((useLocation().state as { edit?: boolean } | null)?.edit === true && idea.canEdit);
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
        <div className="flex items-center gap-3">
          <AuthorLine author={idea.author} createdAt={idea.createdAt} editedAt={idea.editedAt} now={now} />
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <FollowButton username={idea.author.username} />
            <ItemMenu type="idea" id={idea.id} status={idea.status} canEdit={idea.canEdit} onEdit={() => setEditing(true)} onDeleted={() => navigate('/ideas', { replace: true })} />
          </div>
        </div>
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
      {editing ? <IdeaEditor idea={idea} onClose={() => setEditing(false)} /> : idea.body && <UserText testId="idea-body" text={idea.body} className="max-w-article text-article leading-article text-text" />}
      <div className="border-y border-border py-3">
        <LikeButton type="idea" id={idea.id} liked={idea.likedByMe} count={idea.likeCount} />
      </div>
      <section className="flex flex-col gap-4">
        <h2 data-testid="comments-title" className="text-page font-bold text-text">
          {t('community.comments.count', { count: idea.commentCount })}
        </h2>
        <Comments type="idea" id={idea.id} />
      </section>
    </article>
  );
}

/** Title, direction and text can change; the snapshot and the chart never do. */
function IdeaEditor({ idea, onClose }: { idea: Idea; onClose: () => void }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const form = useForm<IdeaValues>({ title: idea.title, body: idea.body, direction: idea.direction }, validateIdea);
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.beginSubmit()) return;
    setBusy(true);
    try {
      await request<Idea>('PATCH', `/ideas/${idea.id}`, form.values);
      await refreshCommunity(client);
      toast.success(t('community.saved'));
      onClose();
    } catch (err) {
      if (!form.applyServerErrors(err instanceof ApiError ? err.details : undefined)) toast.error(errorText(t, err));
      setBusy(false);
    }
  };
  return (
    <form noValidate onSubmit={(e) => void onSubmit(e)} data-testid="idea-editor" aria-label={t('community.ideas.editTitle')} className="flex flex-col gap-5 rounded-site-card border border-border bg-surface p-4 sm:p-5">
      <IdeaFields form={form} />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" data-testid="idea-edit-cancel" onClick={onClose}>
          {t('community.cancel')}
        </Button>
        <Button type="submit" data-testid="idea-edit-save" disabled={busy} aria-busy={busy}>
          {t('community.save')}
        </Button>
      </div>
    </form>
  );
}
