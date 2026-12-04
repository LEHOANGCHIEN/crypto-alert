import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppError } from '../../common/app-error';
import { PrismaService } from '../../prisma/prisma.service';
import { CommunityLimits } from './community-limits';
import { CommunityNotifier } from './community-notifier.service';
import { after, decodeKeyset, encodeKeyset, toPage, type Page } from './cursor';
import type { CreateCommentDto } from './dto/community.dto';
import type { PageQueryDto } from './dto/ideas.dto';
import { PAGE_SIZE, statusName, type PostStatusName } from './feed';
import { authorSelect, type Author } from './profiles.service';
import { addToCommentCount, changeStatus, lockOwn, requireVisible, type PostType } from './targets';
import { contentHash, editFields } from './text';
import { canEdit, canSee, visibleTo, type Viewer } from './visibility';

export type Comment = { id: number; parentId: number | null; author: Author | null; body: string | null; status: PostStatusName | 'deleted'; canEdit: boolean; createdAt: Date; editedAt: Date | null };
export type CommentThread = Comment & { replies: Comment[] };

const commentSelect = { id: true, parentId: true, authorId: true, body: true, status: true, createdAt: true, editedAt: true, author: { select: authorSelect } } satisfies Prisma.CommentSelect;
type CommentRow = Prisma.CommentGetPayload<{ select: typeof commentSelect }>;

const OLDEST_FIRST = [{ createdAt: 'asc' }, { id: 'asc' }] as const;
const on = (type: PostType, id: number) => (type === 'idea' ? { ideaId: id } : { mindId: id });

/** A comment this viewer may not read keeps its place (for its replies) but loses its text and its author. */
const toComment =
  (viewer: Viewer) =>
  (r: CommentRow): Comment => {
    const readable = canSee(r, viewer);
    return {
      id: r.id,
      parentId: r.parentId,
      author: readable ? r.author : null,
      body: readable ? r.body : null,
      status: r.status === 'DELETED' ? 'deleted' : statusName(r.status),
      canEdit: canEdit(r, viewer),
      createdAt: r.createdAt,
      editedAt: readable ? r.editedAt : null,
    };
  };

/** API.md §3.15: comments with one reply level on ideas and minds. */
@Injectable()
export class CommentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: CommunityLimits,
    private readonly notifier: CommunityNotifier,
  ) {}

  /** Top-level comments oldest first, each with all its replies. A deleted or hidden one is listed only while somebody can still read a reply. */
  async list(type: PostType, id: number, q: PageQueryDto, viewer: Viewer): Promise<Page<CommentThread>> {
    await requireVisible(this.prisma, type, id, viewer);
    const visible = visibleTo(viewer);
    const limit = q.limit ?? PAGE_SIZE;
    const rows = await this.prisma.comment.findMany({
      where: { AND: [{ ...on(type, id), parentId: null }, { OR: [visible, { replies: { some: visible } }] }, q.cursor ? after(decodeKeyset(q.cursor)) : {}] },
      orderBy: [...OLDEST_FIRST],
      take: limit + 1,
      select: { ...commentSelect, replies: { where: visible, orderBy: [...OLDEST_FIRST], select: commentSelect } },
    });
    const map = toComment(viewer);
    return toPage(rows, limit, ({ replies, ...row }) => ({ ...map(row), replies: replies.map(map) }), (r) => encodeKeyset({ at: r.createdAt, id: r.id }));
  }

  async create(type: PostType, id: number, viewer: NonNullable<Viewer>, dto: CreateCommentDto): Promise<Comment> {
    const post = await requireVisible(this.prisma, type, id, viewer);
    const parent = dto.parentId == null ? null : await this.topLevel(type, id, dto.parentId, viewer);
    await this.limits.take('community-comment', viewer.id);
    const [row, written] = await this.prisma.$transaction(async (tx) => {
      const comment = await tx.comment.create({ data: { authorId: viewer.id, ...on(type, id), parentId: parent?.id ?? null, body: dto.body, contentHash: contentHash(dto) }, select: commentSelect });
      await addToCommentCount(tx, post, 1);
      return [comment, await this.notifier.commentIn(tx, post, comment, viewer.id, parent?.authorId ?? null)] as const;
    });
    await this.notifier.send(written);
    return toComment(viewer)(row);
  }

  /** The comment that is answered must be readable and on the same page; an answer to an answer belongs to the top-level comment. */
  private async topLevel(type: PostType, id: number, parentId: number, viewer: Viewer): Promise<{ id: number; authorId: number }> {
    const select = { id: true, authorId: true, status: true } as const;
    const parent = await this.prisma.comment.findFirst({ where: { id: parentId, ...on(type, id) }, select: { ...select, parent: { select } } });
    if (!parent || !canSee(parent, viewer)) throw new AppError('COMMENT_NOT_FOUND');
    return parent.parent ?? parent;
  }

  async update(id: number, viewer: NonNullable<Viewer>, body: string): Promise<Comment> {
    const row = await this.prisma.$transaction(async (tx) => {
      const comment = await lockOwn(tx, 'comment', id, viewer);
      if (comment.body !== body) await tx.comment.update({ where: { id }, data: { body, ...editFields(comment, { body }) } });
      return tx.comment.findUniqueOrThrow({ where: { id }, select: commentSelect });
    });
    return toComment(viewer)(row);
  }

  async remove(id: number, viewer: NonNullable<Viewer>): Promise<void> {
    await this.prisma.$transaction(async (tx) => changeStatus(tx, 'comment', await lockOwn(tx, 'comment', id, viewer), 'DELETED'));
  }
}
