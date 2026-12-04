import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { IdeaCard } from '../../shared/api/types';
import { useFormat } from '../../shared/format/useFormat';
import { Card } from '../../shared/ui/Card';
import { DirectionBadge } from './DirectionBadge';
import { CommentIcon, HeartIcon } from './icons';
import { IdeaImage } from './IdeaImage';
import { SymbolChip } from './SymbolChip';
import { UserAvatar } from './UserAvatar';

/** Card of an idea: snapshot 16:9 (the newest candles are on the right, so that side stays), title, pair, direction, author, counts. */
export function IdeaCardView({ idea, now }: { idea: IdeaCard; now: number }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const created = Date.parse(idea.createdAt);
  const url = `/ideas/${idea.id}`;
  return (
    <Card testId={`idea-card-${idea.id}`} className="flex min-w-0 flex-col overflow-hidden">
      <Link to={url} tabIndex={-1} className="block border-b border-border">
        <IdeaImage idea={idea} lazy className="aspect-video w-full bg-surface-2 object-cover object-right-top" />
      </Link>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <Link to={url} data-testid="idea-card-title" className="line-clamp-2 text-balance break-words text-card-title font-semibold text-text hover:text-accent">
          {idea.title}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <SymbolChip symbol={idea.symbol} />
          <DirectionBadge direction={idea.direction} />
        </div>
        <div className="mt-auto flex items-center gap-2 pt-1 text-meta text-text-muted">
          <UserAvatar username={idea.author.username} displayName={idea.author.displayName} size="sm" />
          <Link to={`/u/${idea.author.username}`} data-testid="author-link" className="min-w-0 truncate font-medium text-text hover:text-accent">
            {idea.author.displayName}
          </Link>
          <time dateTime={idea.createdAt} title={fmt.dateTime(created)} className="whitespace-nowrap">
            {fmt.relativeTime(created, now)}
          </time>
          <span className="ml-auto flex shrink-0 items-center gap-3 tabular-nums">
            <span data-testid="idea-card-likes" title={t('community.like.add')} className="flex items-center gap-1">
              <HeartIcon className="h-4 w-4" />
              {fmt.decimal(idea.likeCount, 0)}
            </span>
            <span data-testid="idea-card-comments" title={t('community.comments.title')} className="flex items-center gap-1">
              <CommentIcon className="h-4 w-4" />
              {fmt.decimal(idea.commentCount, 0)}
            </span>
          </span>
        </div>
      </div>
    </Card>
  );
}
