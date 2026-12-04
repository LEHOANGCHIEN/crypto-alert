import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { CommunityPayload, NewNotification, WrittenNotification } from '../notifications/notification.types';
import { NotificationsService } from '../notifications/notifications.service';
import { authorSelect } from './profiles.service';
import { findTarget, type Target } from './targets';
import { excerpt } from './text';
import type { TargetType } from './visibility';

type Tx = Prisma.TransactionClient;
const MAX_FOLLOWERS = 1000;

const targetOf = (post: Target, commentId?: number): CommunityPayload['target'] => ({
  type: post.postType,
  id: post.postId,
  ...(post.title === null ? {} : { title: post.title }),
  symbol: post.symbol,
  ...(commentId === undefined ? {} : { commentId }),
});

/**
 * Community notifications (decision 7e §5). The `…In` methods write inside the caller's transaction; the caller passes the result to
 * `send` after the commit. Nobody is told about their own actions, or about a post they cannot open.
 */
@Injectable()
export class CommunityNotifier implements OnApplicationShutdown {
  private readonly logger = new Logger('CommunityNotifier');
  private readonly running = new Set<Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  send = (written: WrittenNotification[]): Promise<void> => this.notifications.send(written);

  /** A comment tells the author of the post; a reply the author of the comment, and the author of the post if that is somebody else. */
  async commentIn(tx: Tx, post: Target, comment: { id: number; body: string }, actorId: number, parentAuthorId: number | null): Promise<WrittenNotification[]> {
    const payload = { target: targetOf(post, comment.id), excerpt: excerpt(comment.body) };
    const rows: NewNotification[] = [];
    if (parentAuthorId !== null) rows.push({ userId: parentAuthorId, type: 'COMMUNITY_REPLY', payload });
    if (parentAuthorId !== post.authorId) rows.push({ userId: post.authorId, type: 'COMMUNITY_COMMENT', payload });
    return this.write(tx, actorId, rows, post);
  }

  /** Once per person and post, also after unlike and like again. */
  likeIn(tx: Tx, post: Target, actorId: number): Promise<WrittenNotification[]> {
    const payload = { target: targetOf(post), ...(post.title === null ? { excerpt: excerpt(post.body) } : {}) };
    return this.write(tx, actorId, [{ userId: post.authorId, type: 'COMMUNITY_LIKE', payload, dedupeKey: `like:${post.postType}:${post.postId}:${actorId}` }], post);
  }

  followIn(tx: Tx, followeeId: number, actorId: number): Promise<WrittenNotification[]> {
    return this.write(tx, actorId, [{ userId: followeeId, type: 'COMMUNITY_FOLLOW', payload: {}, dedupeKey: `follow:${actorId}` }]);
  }

  /** Hidden by the AI or removed by an admin: the author learns it (no actor: admins stay anonymous). */
  async moderationIn(tx: Tx, type: TargetType, target: Target, status: 'HIDDEN' | 'REMOVED'): Promise<WrittenNotification[]> {
    const post = type === 'comment' ? await findTarget(tx, target.postType, target.postId) : target;
    const payload: CommunityPayload = {
      target: targetOf(post ?? target, type === 'comment' ? target.id : undefined),
      ...(type === 'idea' ? {} : { excerpt: excerpt(target.body) }),
      status: status === 'HIDDEN' ? 'hidden' : 'removed',
    };
    return this.notifications.write(tx, [{ userId: target.authorId, type: 'COMMUNITY_MODERATION', payload, dedupeKey: `mod:${type}:${target.id}:${status}` }]);
  }

  /** The newest followers learn about a new idea. Runs after the answer was sent; a failure is only logged. */
  ideaPublished(ideaId: number): void {
    const job: Promise<void> = this.tellFollowers(ideaId)
      .catch((e: unknown) => this.logger.error(`followers of idea ${ideaId}: ${(e as Error).message}`))
      .finally(() => this.running.delete(job));
    this.running.add(job);
  }

  private async tellFollowers(ideaId: number): Promise<void> {
    const idea = await findTarget(this.prisma, 'idea', ideaId);
    if (idea?.status !== 'PUBLISHED') return;
    const followers = await this.prisma.follow.findMany({ where: { followeeId: idea.authorId }, orderBy: { createdAt: 'desc' }, take: MAX_FOLLOWERS, select: { followerId: true } });
    const payload = { target: targetOf(idea) };
    const rows = followers.map((f): NewNotification => ({ userId: f.followerId, type: 'COMMUNITY_NEW_IDEA', payload, dedupeKey: `idea:${ideaId}` }));
    await this.send(await this.write(this.prisma, idea.authorId, rows, idea));
  }

  /** The only door for notifications with an actor: adds who it was, drops the actor and everybody who cannot open the post. */
  private async write(tx: Tx, actorId: number, rows: NewNotification[], post?: Target): Promise<WrittenNotification[]> {
    const open = (userId: number) => post === undefined || post.status === 'PUBLISHED' || userId === post.authorId;
    const others = rows.filter((r) => r.userId !== actorId && open(r.userId));
    if (others.length === 0) return [];
    const actor = await tx.user.findUniqueOrThrow({ where: { id: actorId }, select: authorSelect });
    return this.notifications.write(tx, others.map((r) => ({ ...r, payload: { actor, ...r.payload } })));
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.all(this.running);
  }
}
