import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { OptionalJwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AiSearchRateLimitGuard } from './ai-search-rate-limit.guard';
import { NewsIdParamDto, NewsListQueryDto } from './dto/news.dto';
import { NewsService } from './news.service';

/** API.md §3.14 (public). Being logged in only changes how `q` is searched. */
@Controller('news')
export class NewsController {
  constructor(private readonly news: NewsService) {}

  @Get()
  @UseGuards(OptionalJwtAuthGuard, AiSearchRateLimitGuard)
  list(@Query() query: NewsListQueryDto, @CurrentUser() user: AuthUser | undefined) {
    return this.news.list(query, user !== undefined);
  }

  @Get('sources')
  sources() {
    return this.news.sources();
  }

  @Get(':id')
  get(@Param() p: NewsIdParamDto) {
    return this.news.get(p.id);
  }
}
