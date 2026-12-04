import { Body, Controller, Delete, Get, Param, Put, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard, OptionalJwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { SymbolParamDto } from '../symbols/dto/symbols.dto';
import { VoteDto } from './dto/community.dto';
import { IdParamDto } from './dto/ideas.dto';
import { ReactionsService } from './reactions.service';
import type { Viewer } from './visibility';

/** API.md §3.15 (likes, follows) and §3.13 (votes). */
@Controller()
export class ReactionsController {
  constructor(private readonly reactions: ReactionsService) {}

  @Put('ideas/:id/like')
  @UseGuards(JwtAuthGuard)
  likeIdea(@Param() p: IdParamDto, @CurrentUser() user: AuthUser) {
    return this.reactions.setLike('idea', p.id, user, true);
  }

  @Delete('ideas/:id/like')
  @UseGuards(JwtAuthGuard)
  unlikeIdea(@Param() p: IdParamDto, @CurrentUser() user: AuthUser) {
    return this.reactions.setLike('idea', p.id, user, false);
  }

  @Put('minds/:id/like')
  @UseGuards(JwtAuthGuard)
  likeMind(@Param() p: IdParamDto, @CurrentUser() user: AuthUser) {
    return this.reactions.setLike('mind', p.id, user, true);
  }

  @Delete('minds/:id/like')
  @UseGuards(JwtAuthGuard)
  unlikeMind(@Param() p: IdParamDto, @CurrentUser() user: AuthUser) {
    return this.reactions.setLike('mind', p.id, user, false);
  }

  @Put('users/:username/follow')
  @UseGuards(JwtAuthGuard)
  follow(@Param('username') username: string, @CurrentUser() user: AuthUser) {
    return this.reactions.setFollow(username, user, true);
  }

  @Delete('users/:username/follow')
  @UseGuards(JwtAuthGuard)
  unfollow(@Param('username') username: string, @CurrentUser() user: AuthUser) {
    return this.reactions.setFollow(username, user, false);
  }

  @Get('symbols/:symbol/votes')
  @UseGuards(OptionalJwtAuthGuard)
  votes(@Param() p: SymbolParamDto, @CurrentUser() viewer: Viewer) {
    return this.reactions.votes(p.symbol, viewer);
  }

  @Put('symbols/:symbol/vote')
  @UseGuards(JwtAuthGuard)
  vote(@Param() p: SymbolParamDto, @CurrentUser() user: AuthUser, @Body() dto: VoteDto) {
    return this.reactions.vote(p.symbol, user, dto.side);
  }

  @Delete('symbols/:symbol/vote')
  @UseGuards(JwtAuthGuard)
  unvote(@Param() p: SymbolParamDto, @CurrentUser() user: AuthUser) {
    return this.reactions.vote(p.symbol, user, null);
  }
}
