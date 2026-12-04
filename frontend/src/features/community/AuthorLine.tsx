import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { Author } from '../../shared/api/types';
import { useFormat } from '../../shared/format/useFormat';
import { UserAvatar } from './UserAvatar';

/** Avatar, name, @username, age and "edited" of an idea, a mind or a comment. */
export function AuthorLine({ author, createdAt, editedAt, now, size = 'md' }: { author: Author; createdAt: string; editedAt: string | null; now: number; size?: 'sm' | 'md' }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const created = Date.parse(createdAt);
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <UserAvatar username={author.username} displayName={author.displayName} size={size} />
      <div className={`flex min-w-0 flex-wrap items-baseline gap-x-2 ${size === 'sm' ? 'text-meta' : 'text-body'}`}>
        <Link to={`/u/${author.username}`} data-testid="author-link" className="max-w-full truncate font-semibold text-text hover:text-accent">
          {author.displayName}
        </Link>
        <span className="truncate text-meta text-text-muted">@{author.username}</span>
        <time dateTime={createdAt} title={fmt.dateTime(created)} className="whitespace-nowrap text-meta text-text-muted">
          {fmt.relativeTime(created, now)}
        </time>
        {editedAt && (
          <span data-testid="edited-label" title={fmt.dateTime(Date.parse(editedAt))} className="whitespace-nowrap text-meta text-text-faint">
            ({t('community.edited')})
          </span>
        )}
      </div>
    </div>
  );
}
