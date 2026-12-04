import { Body, Controller, Get, HttpCode, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { AdminGuard } from '../../common/guards/admin.guard';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AdminService } from './admin.service';
import { ModerationDecisionDto, ModerationTargetDto, ReportDto } from './dto/community.dto';
import { PageQueryDto } from './dto/ideas.dto';
import { ReportsService } from './reports.service';
import { VerifiedEmailGuard } from './verified-email.guard';

/** API.md §3.15: reports of readers. */
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  /** 201 for a new report, 200 when this person reported the item before. */
  @Post()
  @UseGuards(JwtAuthGuard, VerifiedEmailGuard)
  async create(@CurrentUser() user: AuthUser, @Body() dto: ReportDto, @Res({ passthrough: true }) res: Response) {
    if (!(await this.reports.create(user, dto))) res.status(200);
    return { reported: true };
  }
}

/** API.md §3.15: the queue of the admins. */
@Controller('admin/moderation')
@UseGuards(AdminGuard)
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get()
  queue(@Query() q: PageQueryDto) {
    return this.admin.queue(q);
  }

  @Post(':targetType/:id')
  @HttpCode(200)
  decide(@Param() p: ModerationTargetDto, @Body() { action }: ModerationDecisionDto, @CurrentUser() user: AuthUser) {
    return this.admin.decide(p.targetType, p.id, action, user);
  }
}
