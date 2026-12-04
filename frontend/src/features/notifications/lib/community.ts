import type { TFunction } from 'i18next';
import type { CommunityNotification, Notification } from '../../../shared/api/types';

/** The sentence of a community notification (API.md §5). Names and titles are inserted as plain text. */
export function communityText(t: TFunction, { type, payload: { actor, target, status } }: CommunityNotification): string {
  const values = { actor: actor?.displayName ?? '', title: target?.title ?? '', symbol: target?.symbol ?? '' };
  const bySymbol = target?.title === undefined ? 'symbol' : undefined;
  if (type === 'COMMUNITY_MODERATION') return t(`notifications.${type}.${status ?? 'hidden'}`, { ...values, context: target?.commentId === undefined ? bySymbol : 'comment' });
  return t(`notifications.${type}`, { ...values, context: type === 'COMMUNITY_FOLLOW' ? undefined : bySymbol });
}

/** The page a community notification is about: the post (at the comment), or the profile of a new follower. */
export function communityPath({ payload: { actor, target } }: CommunityNotification): string {
  if (!target) return `/u/${actor?.username ?? ''}`;
  return `/${target.type}s/${target.id}${target.commentId === undefined ? '' : `#comment-${target.commentId}`}`;
}

/** Pair a notification is about; `undefined` for a new follower. */
export const notificationSymbol = (n: Notification): string | undefined => (n.type === 'ALERT_TRIGGERED' ? n.payload.symbol : n.payload.target?.symbol);
