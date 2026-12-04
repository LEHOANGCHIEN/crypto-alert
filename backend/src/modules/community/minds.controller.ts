import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard, OptionalJwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CreateMindDto, UpdateMindDto } from './dto/community.dto';
import { IdParamDto, MindsQueryDto } from './dto/ideas.dto';
import { MindsService } from './minds.service';
import { VerifiedEmailGuard } from './verified-email.guard';
import type { Viewer } from './visibility';

/** API.md §3.15. */
@Controller('minds')
export class MindsController {
  constructor(private readonly minds: MindsService) {}

  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  list(@Query() q: MindsQueryDto, @CurrentUser() viewer: Viewer) {
    return this.minds.list(q, viewer);
  }

  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  get(@Param() p: IdParamDto, @CurrentUser() viewer: Viewer) {
    return this.minds.get(p.id, viewer);
  }

  @Post()
  @UseGuards(JwtAuthGuard, VerifiedEmailGuard)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateMindDto) {
    return this.minds.create(user, dto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  update(@Param() p: IdParamDto, @CurrentUser() user: AuthUser, @Body() dto: UpdateMindDto) {
    return this.minds.update(p.id, user, dto.body);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  remove(@Param() p: IdParamDto, @CurrentUser() user: AuthUser) {
    return this.minds.remove(p.id, user);
  }
}
