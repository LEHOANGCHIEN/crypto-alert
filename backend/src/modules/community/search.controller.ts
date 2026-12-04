import { Controller, Get, Query } from '@nestjs/common';
import { SearchQueryDto } from './dto/community.dto';
import { IdeasService } from './ideas.service';
import { ProfilesService } from './profiles.service';

/** API.md §3.15: the groups "Ideas" and "Users" of the search dialog. */
@Controller('community')
export class SearchController {
  constructor(
    private readonly ideas: IdeasService,
    private readonly profiles: ProfilesService,
  ) {}

  @Get('search')
  async search(@Query() { q }: SearchQueryDto) {
    const [ideas, users] = await Promise.all([this.ideas.search(q), this.profiles.search(q)]);
    return { ideas, users };
  }
}
