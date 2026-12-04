import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { OptionalJwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PageQueryDto } from './dto/ideas.dto';
import { ProfilesService } from './profiles.service';
import type { Viewer } from './visibility';

/** API.md §3.15. `/users/me…` belongs to UsersController, which is registered first. */
@Controller('users/:username')
export class ProfilesController {
  constructor(private readonly profiles: ProfilesService) {}

  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  get(@Param('username') username: string, @CurrentUser() viewer: Viewer) {
    return this.profiles.get(username, viewer);
  }

  @Get('followers')
  followers(@Param('username') username: string, @Query() q: PageQueryDto) {
    return this.profiles.people(username, 'followers', q);
  }

  @Get('following')
  following(@Param('username') username: string, @Query() q: PageQueryDto) {
    return this.profiles.people(username, 'following', q);
  }
}
