import { Prisma } from '@prisma/client';
import { AppError } from '../../common/app-error';
import { canEdit, canSee, NOT_FOUND, type TargetType, type Viewer } from './visibility';

type Db = Prisma.TransactionClient;
type Status = 'PUBLISHED' | 'HIDDEN' | 'REMOVED' | 'DELETED';
export type PostType = Exclude<TargetType, 'comment'>;

/** What every kind of item has in common; `title` only for ideas, `postType`/`postId` = the page it belongs to. */
export type Target = { id: number; authorId: number; status: Status; title: string | null; body: string; symbol: string; contentHash: string; reviewedAt: Date | null; postType: PostType; postId: number };

const common = { id: true, authorId: true, status: true, body: true, contentHash: true, reviewedAt: true } as const;

export async function findTarget(db: Db, type: TargetType, id: number): Promise<Target | null> {
  if (type === 'idea') {
    const row = await db.idea.findUnique({ where: { id }, select: { ...common, symbol: true, title: true } });
    return row && { ...row, postType: 'idea', postId: id };
  }
  if (type === 'mind') {
    const row = await db.mind.findUnique({ where: { id }, select: { ...common, symbol: true } });
    return row && { ...row, title: null, postType: 'mind', postId: id };
  }
  const row = await db.comment.findUnique({ where: { id }, select: { ...common, idea: { select: { id: true, symbol: true } }, mind: { select: { id: true, symbol: true } } } });
  if (!row) return null;
  const { idea, mind, ...rest } = row;
  return { ...rest, title: null, symbol: (idea ?? mind)!.symbol, postType: idea ? 'idea' : 'mind', postId: (idea ?? mind)!.id };
}

/** The item, or the same `*_NOT_FOUND` as a missing one when this viewer may not see it. A comment also needs its page to be visible. */
export async function requireVisible(db: Db, type: TargetType, id: number, viewer: Viewer): Promise<Target> {
  const target = await findTarget(db, type, id);
  if (!target || !canSee(target, viewer)) throw new AppError(NOT_FOUND[type]);
  if (type === 'comment') {
    const post = await findTarget(db, target.postType, target.postId);
    if (!post || !canSee(post, viewer)) throw new AppError(NOT_FOUND[type]);
  }
  return target;
}

/** Columns of a report about this item. */
export const reportOn = (type: TargetType, id: number) => (type === 'idea' ? { ideaId: id } : type === 'mind' ? { mindId: id } : { commentId: id });

const TABLE: Record<TargetType, Prisma.Sql> = { idea: Prisma.raw('ideas'), mind: Prisma.raw('minds'), comment: Prisma.raw('comments') };

/** Reads the item under a row lock, so an edit, a report, an admin decision and an AI verdict never overwrite each other. */
export async function lockTarget(tx: Db, type: TargetType, id: number): Promise<Target | null> {
  await tx.$queryRaw`SELECT 1 FROM ${TABLE[type]} WHERE id = ${id} FOR UPDATE`;
  return findTarget(tx, type, id);
}

/** For edit and delete: only the author, and nothing that is already deleted. */
export async function lockOwn(tx: Db, type: TargetType, id: number, viewer: NonNullable<Viewer>): Promise<Target> {
  const target = await lockTarget(tx, type, id);
  if (!target || !canEdit(target, viewer)) throw new AppError(NOT_FOUND[type]);
  return target;
}

type ModerationPatch = Prisma.IdeaUpdateInput & Prisma.MindUpdateInput & Prisma.CommentUpdateInput;
export async function updateTarget(tx: Db, type: TargetType, id: number, data: Pick<ModerationPatch, 'status' | 'hiddenBy' | 'modStatus' | 'modInputHash' | 'modCategories' | 'modAttempts' | 'modAt' | 'reviewedAt'>): Promise<void> {
  if (type === 'idea') await tx.idea.update({ where: { id }, data });
  else if (type === 'mind') await tx.mind.update({ where: { id }, data });
  else await tx.comment.update({ where: { id }, data });
}

export async function addToCommentCount(tx: Db, post: { postType: PostType; postId: number }, by: 1 | -1): Promise<void> {
  const args = { where: { id: post.postId }, data: { commentCount: { increment: by } } };
  if (post.postType === 'idea') await tx.idea.update(args);
  else await tx.mind.update(args);
}

/**
 * Text that is not public any more also leaves the notifications of everybody but its author: the sentence stays, without title and quote.
 */
async function forgetText(tx: Db, type: TargetType, target: Target): Promise<void> {
  const [about, payload] =
    type === 'comment' ? [{ target: { commentId: target.id } }, Prisma.sql`payload - 'excerpt'`] : [{ target: { type, id: target.id } }, Prisma.sql`(payload - 'excerpt') #- '{target,title}'`];
  await tx.$executeRaw`
    UPDATE notifications SET payload = ${payload}
    WHERE type <> 'ALERT_TRIGGERED' AND user_id <> ${target.authorId} AND payload @> ${JSON.stringify(about)}::jsonb`;
}

/** The only way a status changes after publishing: a comment that stops or starts being published also changes the counter of its page. */
export async function changeStatus(tx: Db, type: TargetType, target: Target, status: Status, data: Parameters<typeof updateTarget>[3] = {}): Promise<void> {
  await updateTarget(tx, type, target.id, { ...data, status });
  if (target.status === 'PUBLISHED' && status !== 'PUBLISHED') await forgetText(tx, type, target);
  const published = Number(status === 'PUBLISHED') - Number(target.status === 'PUBLISHED');
  if (type === 'comment' && published !== 0) await addToCommentCount(tx, target, published as 1 | -1);
}
