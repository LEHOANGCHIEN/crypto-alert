import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/app-error';
import { PrismaService } from '../../prisma/prisma.service';
import { CommunityLimits } from './community-limits';
import type { ReportDto, ReportReasonName } from './dto/community.dto';
import { changeStatus, lockTarget, requireVisible, reportOn } from './targets';
import { canSee, NOT_FOUND, type Viewer } from './visibility';

const REPORTS_TO_HIDE = 3;

/** API.md §3.15, `POST /reports`: 3 open reports of different people hide an item until an admin decides. */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: CommunityLimits,
  ) {}

  /** Returns whether the report is new; a second one of the same person changes nothing and is not counted. */
  async create(user: NonNullable<Viewer>, { targetType, targetId, reason, note }: ReportDto): Promise<boolean> {
    const target = await requireVisible(this.prisma, targetType, targetId, user);
    if (target.authorId === user.id) throw new AppError('FORBIDDEN');
    const on = reportOn(targetType, targetId);
    if ((await this.prisma.report.count({ where: { reporterId: user.id, ...on } })) > 0) return false;
    await this.limits.take('community-report', user.id);
    return this.prisma.$transaction(async (tx) => {
      const locked = await lockTarget(tx, targetType, targetId);
      if (!locked || !canSee(locked, user)) throw new AppError(NOT_FOUND[targetType]);
      const { count } = await tx.report.createMany({ data: [{ reporterId: user.id, ...on, reason: reason.toUpperCase() as Uppercase<ReportReasonName>, note }], skipDuplicates: true });
      if (count === 0) return false;
      if (locked.status === 'PUBLISHED' && (await tx.report.count({ where: { ...on, resolvedAt: null } })) >= REPORTS_TO_HIDE) await changeStatus(tx, targetType, locked, 'HIDDEN', { hiddenBy: 'REPORTS' });
      return true;
    });
  }
}
