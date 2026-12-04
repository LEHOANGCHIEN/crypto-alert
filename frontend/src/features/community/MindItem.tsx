import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { request } from '../../shared/api/http';
import type { Mind } from '../../shared/api/types';
import { useFormat } from '../../shared/format/useFormat';
import { Card } from '../../shared/ui/Card';
import { AuthorLine } from './AuthorLine';
import { Comments } from './Comments';
import { Composer } from './Composer';
import { CommentIcon } from './icons';
import { ItemMenu } from './ItemMenu';
import { LikeButton } from './LikeButton';
import { refreshCommunity } from './queries';
import { StatusBadge, StatusBanner } from './StatusBanner';
import { SymbolChip } from './SymbolChip';
import { UserText } from './UserText';

export const MIND_MAX = 1000;

/** One mind with like and comments (opened in place); `open` on its own page (AC-COMM-07). */
export function MindItem({ mind, now, open = false, badge = false, onDeleted }: { mind: Mind; now: number; open?: boolean; /** Own list: a badge instead of the banner. */ badge?: boolean; onDeleted?: () => void | Promise<void> }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const client = useQueryClient();
  const [showComments, setShowComments] = useState(open);
  const [editing, setEditing] = useState(false);
  return (
    <Card testId={`mind-${mind.id}`} className="flex flex-col gap-3 p-4 sm:p-5">
      {!badge && <StatusBanner status={mind.status} />}
      <div className="flex items-start justify-between gap-2">
        <AuthorLine author={mind.author} createdAt={mind.createdAt} editedAt={mind.editedAt} now={now} />
        <ItemMenu type="mind" id={mind.id} status={mind.status} canEdit={mind.canEdit} onEdit={() => setEditing(true)} onDeleted={onDeleted} />
      </div>
      {editing ? (
        <Composer
          name={`edit-mind-${mind.id}`}
          label={t('community.minds.field')}
          max={MIND_MAX}
          initial={mind.body}
          autoFocus
          submitLabel={t('community.save')}
          onSubmit={async (body) => {
            await request('PATCH', `/minds/${mind.id}`, { body });
            await refreshCommunity(client);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <UserText testId="mind-body" text={mind.body} className="text-body text-text" />
      )}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {badge && <StatusBadge status={mind.status} />}
        <SymbolChip symbol={mind.symbol} />
        <LikeButton type="mind" id={mind.id} liked={mind.likedByMe} count={mind.likeCount} />
        <button
          type="button"
          data-testid="mind-comments-toggle"
          aria-expanded={showComments}
          aria-label={t('community.comments.count', { count: mind.commentCount })}
          title={t('community.comments.title')}
          onClick={() => setShowComments((s) => !s)}
          className="flex items-center gap-1.5 rounded-button py-1 text-body text-text-muted hover:text-accent"
        >
          <CommentIcon />
          <span data-testid="mind-comment-count" className="tabular-nums">
            {fmt.decimal(mind.commentCount, 0)}
          </span>
        </button>
      </div>
      {showComments && (
        <div className="border-t border-border pt-4">
          <Comments type="mind" id={mind.id} />
        </div>
      )}
    </Card>
  );
}
