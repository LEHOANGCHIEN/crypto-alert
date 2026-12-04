import { useTranslation } from 'react-i18next';
import { useFormat } from '../../shared/format/useFormat';
import { HeartIcon } from './icons';
import { useLike, type PostType } from './queries';
import { useLoginFirst } from './useLoginFirst';

/** Like / unlike with the count (AC-COMM-06). Not a price direction: accent colour, never up/down. */
export function LikeButton({ type, id, liked, count }: { type: PostType; id: number; liked: boolean; count: number }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const like = useLike(type, id);
  const loginFirst = useLoginFirst();
  return (
    <button
      type="button"
      data-testid="like-button"
      aria-pressed={liked}
      aria-label={t(liked ? 'community.like.remove' : 'community.like.add')}
      title={t(liked ? 'community.like.remove' : 'community.like.add')}
      disabled={like.isPending}
      onClick={() => loginFirst(() => like.mutate(!liked))}
      className={`flex items-center gap-1.5 rounded-button py-1 text-body hover:text-accent ${liked ? 'text-accent' : 'text-text-muted'}`}
    >
      <HeartIcon filled={liked} />
      <span data-testid="like-count" className="tabular-nums">
        {fmt.decimal(count, 0)}
      </span>
    </button>
  );
}
