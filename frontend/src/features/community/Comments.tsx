import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { request } from '../../shared/api/http';
import type { Comment, CommentThread } from '../../shared/api/types';
import { useAuth } from '../../shared/auth/auth.store';
import { useNow } from '../../shared/format/useNow';
import { AuthorLine } from './AuthorLine';
import { Composer } from './Composer';
import { ItemMenu } from './ItemMenu';
import { uniqueItems } from './lib/feed';
import { LoadMore } from './LoadMore';
import { LoginHint } from './LoginHint';
import { LoadError } from '../../shared/ui/PageState';
import { refreshCommunity, useComments, type PostType } from './queries';
import { UserText } from './UserText';

const MAX = 2000;

/** Comments of an idea or a mind, one reply level (AC-COMM-05). `#comment-<id>` loads pages until that comment is there. */
export function Comments({ type, id }: { type: PostType; id: number }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const now = useNow();
  const user = useAuth((s) => s.user);
  const list = useComments(type, id);
  const threads = uniqueItems(list.data?.pages);
  const wanted = Number(/^#comment-(\d+)$/.exec(useLocation().hash)?.[1] ?? 0);
  const found = threads.some((c) => c.id === wanted || c.replies.some((r) => r.id === wanted));

  const { hasNextPage, isFetching, isError, fetchNextPage } = list;
  useEffect(() => {
    if (wanted && !found && hasNextPage && !isFetching && !isError) void fetchNextPage();
  }, [wanted, found, hasNextPage, isFetching, isError, fetchNextPage]);
  useEffect(() => {
    if (found) document.getElementById(`comment-${wanted}`)?.scrollIntoView({ block: 'center' });
  }, [found, wanted]);

  const send = async (body: string, parentId?: number) => {
    await request<Comment>('POST', `/${type}s/${id}/comments`, { body, ...(parentId && { parentId }) });
    await refreshCommunity(client);
  };

  return (
    <div data-testid="comments" className="flex flex-col gap-5">
      {user ? (
        <Composer name={`comment-${type}-${id}`} label={t('community.comments.field')} placeholder={t('community.comments.placeholder')} max={MAX} submitLabel={t('community.comments.submit')} onSubmit={(body) => send(body)} />
      ) : (
        <LoginHint testId="comments-login" text={t('community.comments.login')} />
      )}
      {list.isPending ? (
        <div aria-busy="true" className="h-16 skeleton rounded-input bg-surface-2" />
      ) : !list.data ? (
        <LoadError error={list.error} retry={() => void list.refetch()} />
      ) : threads.length === 0 ? (
        <p data-testid="comments-empty" className="text-body text-text-muted">
          {t('community.comments.empty')}
        </p>
      ) : (
        <>
          <ul className="flex flex-col gap-5">
            {threads.map((thread) => (
              <Thread key={thread.id} thread={thread} now={now} wanted={wanted} onReply={user ? (body, parentId) => send(body, parentId) : undefined} />
            ))}
          </ul>
          <LoadMore list={list} />
        </>
      )}
    </div>
  );
}

type Reply = (body: string, parentId: number) => Promise<void>;

function Thread({ thread, now, wanted, onReply }: { thread: CommentThread; now: number; wanted: number; onReply?: Reply }) {
  const { t } = useTranslation();
  /** The comment that is answered: the thread itself or one of its replies. */
  const [target, setTarget] = useState<Comment | null>(null);
  const reply = onReply && ((c: Comment) => setTarget(c));
  return (
    <li className="flex flex-col gap-4">
      <CommentItem comment={thread} now={now} wanted={wanted} onReply={reply} />
      {(thread.replies.length > 0 || target) && (
        <div className="ml-4 flex flex-col gap-4 border-l border-border pl-4 sm:ml-5 sm:pl-5">
          {thread.replies.length > 0 && (
            <ul className="flex flex-col gap-4">
              {thread.replies.map((r) => (
                <li key={r.id}>
                  <CommentItem comment={r} now={now} wanted={wanted} onReply={reply} />
                </li>
              ))}
            </ul>
          )}
          {target && onReply && (
            <Composer
              key={target.id}
              name={`reply-${target.id}`}
              label={t('community.comments.replyTo', { name: target.author?.displayName ?? '' })}
              max={MAX}
              rows={2}
              autoFocus
              submitLabel={t('community.comments.submit')}
              onSubmit={async (body) => {
                await onReply(body, target.id);
                setTarget(null);
              }}
              onCancel={() => setTarget(null)}
            />
          )}
        </div>
      )}
    </li>
  );
}

function CommentItem({ comment: c, now, wanted, onReply }: { comment: Comment; now: number; wanted: number; onReply?: (c: Comment) => void }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const frame = `scroll-mt-4 rounded-input ${c.id === wanted ? 'bg-surface-2 p-3' : ''}`;

  if (c.body === null || c.author === null) {
    return (
      <p id={`comment-${c.id}`} data-testid={`comment-${c.id}`} data-status={c.status} className={`text-body italic text-text-faint ${frame}`}>
        {t(c.status === 'deleted' ? 'community.comments.deleted' : 'community.comments.unavailable')}
      </p>
    );
  }
  return (
    <div id={`comment-${c.id}`} data-testid={`comment-${c.id}`} data-status={c.status} className={`flex flex-col gap-2 ${frame}`}>
      <div className="flex items-start justify-between gap-2">
        <AuthorLine author={c.author} createdAt={c.createdAt} editedAt={c.editedAt} now={now} size="sm" />
        <ItemMenu type="comment" id={c.id} status={c.status} canEdit={c.canEdit} onEdit={() => setEditing(true)} />
      </div>
      {(c.status === 'hidden' || c.status === 'removed') && (
        <p role="status" data-testid="comment-status" className="text-meta text-warning">
          {t(`community.status.${c.status}Banner`)}
        </p>
      )}
      {editing ? (
        <Composer
          name={`edit-comment-${c.id}`}
          label={t('community.comments.field')}
          max={MAX}
          initial={c.body}
          autoFocus
          submitLabel={t('community.save')}
          onSubmit={async (body) => {
            await request('PATCH', `/comments/${c.id}`, { body });
            await refreshCommunity(client);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          <UserText testId="comment-body" text={c.body} className="text-body text-text" />
          {onReply && (
            <button type="button" data-testid={`reply-to-${c.id}`} onClick={() => onReply(c)} className="self-start text-meta font-medium text-text-muted hover:text-accent">
              {t('community.comments.reply')}
            </button>
          )}
        </>
      )}
    </div>
  );
}
