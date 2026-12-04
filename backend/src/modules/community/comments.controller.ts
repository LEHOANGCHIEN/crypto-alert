import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard, OptionalJwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CommentsService } from './comments.service';
import { CreateCommentDto, UpdateCommentDto } from './dto/community.dto';
import { IdParamDto, PageQueryDto } from './dto/ideas.dto';
import { VerifiedEmailGuard } from './verified-email.guard';
import type { Viewer } from './visibility';

/** API.md §3.15. */
@Controller()
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}

  @Get('ideas/:id/comments')
  @UseGuards(OptionalJwtAuthGuard)
  ofIdea(@Param() p: IdParamDto, @Query() q: PageQueryDto, @CurrentUser() viewer: Viewer) {
    return this.comments.list('idea', p.id, q, viewer);
  }

  @Get('minds/:id/comments')
  @UseGuards(OptionalJwtAuthGuard)
  ofMind(@Param() p: IdParamDto, @Query() q: PageQueryDto, @CurrentUser() viewer: Viewer) {
    return this.comments.list('mind', p.id, q, viewer);
  }

  @Post('ideas/:id/comments')
  @UseGuards(JwtAuthGuard, VerifiedEmailGuard)
  onIdea(@Param() p: IdParamDto, @CurrentUser() user: AuthUser, @Body() dto: CreateCommentDto) {
    return this.comments.create('idea', p.id, user, dto);
  }

  @Post('minds/:id/comments')
  @UseGuards(JwtAuthGuard, VerifiedEmailGuard)
  onMind(@Param() p: IdParamDto, @CurrentUser() user: AuthUser, @Body() dto: CreateCommentDto) {
    return this.comments.create('mind', p.id, user, dto);
  }

  @Patch('comments/:id')
  @UseGuards(JwtAuthGuard)
  update(@Param() p: IdParamDto, @CurrentUser() user: AuthUser, @Body() dto: UpdateCommentDto) {
    return this.comments.update(p.id, user, dto.body);
  }

  @Delete('comments/:id')
  @UseGuards(JwtAuthGuard)
  remove(@Param() p: IdParamDto, @CurrentUser() user: AuthUser) {
    return this.comments.remove(p.id, user);
  }
}
