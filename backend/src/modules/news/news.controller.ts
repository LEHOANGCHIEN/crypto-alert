import { Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard, OptionalJwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AiSearchRateLimitGuard } from './ai-search-rate-limit.guard';
import { NewsIdParamDto, NewsListQueryDto } from './dto/news.dto';
import { NewsTranslateService } from './news-translate.service';
import { NewsService } from './news.service';
import { DemoAllowed } from '../../common/demo/demo-allowed.decorator';

/** API.md §3.14 (public). Being logged in only changes how `q` is searched; translating an article needs a user. */
@Controller('news')
export class NewsController {
  constructor(
    private readonly news: NewsService,
    private readonly translator: NewsTranslateService,
  ) {}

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

  @Post(':id/translate')
  @DemoAllowed()
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  translate(@Param() p: NewsIdParamDto, @CurrentUser() user: AuthUser) {
    return this.translator.translate(p.id, user.id);
  }
}
