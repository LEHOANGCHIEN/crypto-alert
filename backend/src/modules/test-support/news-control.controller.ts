import { Body, Controller, Inject, Post } from '@nestjs/common';
import { AppError } from '../../common/app-error';
import { NEWS_PROVIDER, type NewsProvider } from '../news/news.types';
import { MockNewsProvider } from '../news/providers/mock/mock-news.provider';
import { NewsFeedDto } from './dto/news-control.dto';

/** The mock news feeds of API.md §3.8 (Phase 7d). */
@Controller('test/news')
export class NewsControlController {
  constructor(@Inject(NEWS_PROVIDER) private readonly provider: NewsProvider) {}

  /** Replaces the items of one mock feed; `error` makes only that feed fail. */
  @Post('feed')
  feed(@Body() body: NewsFeedDto) {
    if (!(this.provider instanceof MockNewsProvider)) throw new AppError('NOT_FOUND');
    const items = body.items.map((i) => ({ title: i.title, link: i.link, summary: i.description ?? '', publishedAt: i.publishedAt ?? null }));
    if (!this.provider.setFeed(body.source, items, body.error ?? null)) throw new AppError('NOT_FOUND');
    return { ok: true };
  }
}
