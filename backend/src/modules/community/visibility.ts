import { Prisma } from '@prisma/client';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import type { ErrorCode } from '../../common/error-codes';

/**
 * Who may see an idea, mind or comment (decision 7e §2). This is the only file with these rules: every list, detail, image, comment,
 * like, report, search, profile and count uses it.
 *   PUBLISHED  everyone
 *   HIDDEN     the author and admins (blocked by the AI, 3 reports or an admin)
 *   REMOVED    the author and admins
 *   DELETED    nobody (the author deleted it)
 */
export type Viewer = AuthUser | undefined;
export type TargetType = 'idea' | 'mind' | 'comment';
export const NOT_FOUND: Record<TargetType, ErrorCode> = { idea: 'IDEA_NOT_FOUND', mind: 'MIND_NOT_FOUND', comment: 'COMMENT_NOT_FOUND' };

/** Feeds, counts, search, profiles and sections: the same for every viewer, also for the author. */
export const PUBLIC = { status: 'PUBLISHED' } as const;
export const PUBLIC_SQL = (alias: string) => Prisma.raw(`${alias}.status = 'PUBLISHED'`);

/** The author's own list (`mine=true`, /me/ideas). */
export const own = (authorId: number) => ({ authorId, status: { not: 'DELETED' as const } });

/** Rows this viewer may read, as a filter: the same rule as `canSee`. */
export function visibleTo(viewer: Viewer) {
  const notDeleted = { status: { not: 'DELETED' as const } };
  if (viewer?.role === 'admin') return notDeleted;
  return viewer ? { OR: [PUBLIC, { authorId: viewer.id, ...notDeleted }] } : PUBLIC;
}

type Guarded = { authorId: number; status: 'PUBLISHED' | 'HIDDEN' | 'REMOVED' | 'DELETED' };

/** Everyone may see it: the same rule as `PUBLIC`, for one item already loaded. */
export const isPublic = (item: Pick<Guarded, 'status'>): boolean => item.status === PUBLIC.status;

export function canSee(item: Guarded, viewer: Viewer): boolean {
  if (item.status === 'DELETED') return false;
  return isPublic(item) || (viewer !== undefined && (viewer.role === 'admin' || viewer.id === item.authorId));
}

/** Only the author edits and deletes, also while the item is hidden or removed. */
export const canEdit = (item: Guarded, viewer: Viewer): boolean => viewer !== undefined && viewer.id === item.authorId && item.status !== 'DELETED';
