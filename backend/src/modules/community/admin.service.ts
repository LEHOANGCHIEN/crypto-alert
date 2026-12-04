import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppError } from '../../common/app-error';
import { PrismaService } from '../../prisma/prisma.service';
import { CommunityNotifier } from './community-notifier.service';
import { decodeQueue, encodeQueue, toPage, type Page } from './cursor';
import type { ReportReasonName } from './dto/community.dto';
import type { PageQueryDto } from './dto/ideas.dto';
import { PAGE_SIZE, statusName, type PostStatusName } from './feed';
import { authorSelect, type Author } from './profiles.service';
import { changeStatus, lockTarget, reportOn, type PostType } from './targets';
import { NOT_FOUND, type TargetType, type Viewer } from './visibility';

export type ModerationItem = {
  targetType: TargetType; id: number; status: PostStatusName; hiddenBy: 'ai' | 'reports' | 'admin' | null; author: Author; title: string | null; body: string;
  parent: { type: PostType; id: number } | null;
  modStatus: 'pending' | 'allow' | 'review' | 'block' | 'skipped'; categories: string[];
  reports: { count: number; reasons: { reason: ReportReasonName; count: number }[]; notes: string[] };
  createdAt: Date;
}; // prettier-ignore

const select = {
  id: true, status: true, hiddenBy: true, body: true, modStatus: true, modCategories: true, createdAt: true,
  author: { select: authorSelect },
  reports: { where: { resolvedAt: null }, orderBy: { id: 'asc' as const }, select: { reason: true, note: true } },
}; // prettier-ignore
type Row = Prisma.MindGetPayload<{ select: typeof select }>;

const lower = <T extends string>(v: T) => v.toLowerCase() as Lowercase<T>;

/** What waits for a decision: hidden, judged `review`/`block` by the AI and not looked at yet, or reported. */
const waiting = (reportColumn: string) => Prisma.sql`
  (t.status = 'HIDDEN' OR (t.status <> 'DELETED' AND (
    (t.mod_status IN ('REVIEW', 'BLOCK') AND t.reviewed_at IS NULL)
    OR EXISTS (SELECT 1 FROM reports r WHERE r.${Prisma.raw(reportColumn)} = t.id AND r.resolved_at IS NULL))))`;

function toItem(targetType: TargetType, row: Row, title: string | null, parent: ModerationItem['parent']): ModerationItem {
  const { status, hiddenBy, modStatus, modCategories, reports, ...rest } = row;
  const counts = new Map<ReportReasonName, number>();
  for (const { reason } of reports) counts.set(lower(reason), (counts.get(lower(reason)) ?? 0) + 1);
  return {
    targetType, ...rest, title, parent, status: statusName(status), hiddenBy: hiddenBy && lower(hiddenBy), modStatus: lower(modStatus), categories: modCategories,
    reports: { count: reports.length, reasons: [...counts].map(([reason, count]) => ({ reason, count })), notes: reports.flatMap((r) => (r.note ? [r.note] : [])) },
  }; // prettier-ignore
}

/** API.md §3.15, `/admin/moderation`. */
@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifier: CommunityNotifier,
  ) {}

  async queue(q: PageQueryDto): Promise<Page<ModerationItem>> {
    const limit = q.limit ?? PAGE_SIZE;
    const cursor = q.cursor ? decodeQueue(q.cursor) : null;
    const rows = await this.prisma.$queryRaw<{ kind: number; id: number; created_at: Date }[]>`
      SELECT kind, id, created_at FROM (
        SELECT 0 AS kind, t.id, t.created_at FROM ideas t WHERE ${waiting('idea_id')}
        UNION ALL SELECT 1, t.id, t.created_at FROM minds t WHERE ${waiting('mind_id')}
        UNION ALL SELECT 2, t.id, t.created_at FROM comments t LEFT JOIN ideas i ON i.id = t.idea_id LEFT JOIN minds m ON m.id = t.mind_id
          WHERE ${waiting('comment_id')} AND COALESCE(i.status, m.status) <> 'DELETED'
      ) queue
      ${cursor ? Prisma.sql`WHERE (created_at, id, kind) < (${cursor.at}, ${cursor.id}, ${cursor.kind})` : Prisma.empty}
      ORDER BY created_at DESC, id DESC, kind DESC
      LIMIT ${limit + 1}`;
    const ids = (kind: number) => ({ where: { id: { in: rows.filter((r) => r.kind === kind).map((r) => r.id) } } });
    const [ideas, minds, comments] = await Promise.all([
      this.prisma.idea.findMany({ ...ids(0), select: { ...select, title: true } }),
      this.prisma.mind.findMany({ ...ids(1), select }),
      this.prisma.comment.findMany({ ...ids(2), select: { ...select, ideaId: true, mindId: true } }),
    ]);
    const items = new Map<string, ModerationItem>([
      ...ideas.map(({ title, ...row }) => [`0:${row.id}`, toItem('idea', row, title, null)] as const),
      ...minds.map((row) => [`1:${row.id}`, toItem('mind', row, null, null)] as const),
      ...comments.map(({ ideaId, mindId, ...row }) => [`2:${row.id}`, toItem('comment', row, null, ideaId === null ? { type: 'mind', id: mindId! } : { type: 'idea', id: ideaId })] as const),
    ]);
    const page = toPage(rows, limit, (r) => items.get(`${r.kind}:${r.id}`), (r) => encodeQueue({ at: r.created_at, id: r.id, kind: r.kind }));
    return { items: page.items.filter((i) => i !== undefined), nextCursor: page.nextCursor };
  }

  /** Both decisions close the reports and the AI verdict of the current text; `remove` tells the author. */
  async decide(type: TargetType, id: number, action: 'restore' | 'remove', admin: NonNullable<Viewer>): Promise<{ status: PostStatusName }> {
    const status = action === 'restore' ? 'PUBLISHED' : 'REMOVED';
    const written = await this.prisma.$transaction(async (tx) => {
      const target = await lockTarget(tx, type, id);
      if (!target || target.status === 'DELETED') throw new AppError(NOT_FOUND[type]);
      const now = new Date();
      await changeStatus(tx, type, target, status, { hiddenBy: action === 'restore' ? null : 'ADMIN', reviewedAt: now });
      await tx.report.updateMany({ where: { ...reportOn(type, id), resolvedAt: null }, data: { resolvedAt: now } });
      return status === 'REMOVED' && target.authorId !== admin.id ? this.notifier.moderationIn(tx, type, target, status) : [];
    });
    await this.notifier.send(written);
    return { status: statusName(status) };
  }
}
