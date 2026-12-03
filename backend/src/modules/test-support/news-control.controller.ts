import { Body, Controller, Get, Inject, Post } from '@nestjs/common';
import { AppError } from '../../common/app-error';
import { ARTICLE_PAGE_PROVIDER, type ArticlePageProvider } from '../news/article-page.types';
import { NEWS_PROVIDER, type NewsProvider } from '../news/news.types';
import { MockArticleProvider } from '../news/providers/mock/mock-article.provider';
import { MockNewsProvider } from '../news/providers/mock/mock-news.provider';
import { NewsFeedDto } from './dto/news-control.dto';

/** The mock news feeds of API.md §3.8 (Phase 7d). */
@Controller('test/news')
export class NewsControlController {
  constructor(
    @Inject(NEWS_PROVIDER) private readonly provider: NewsProvider,
    @Inject(ARTICLE_PAGE_PROVIDER) private readonly pages: ArticlePageProvider,
  ) {}

  /** Replaces the items of one mock feed; `error` makes only that feed fail. */
  @Post('feed')
  feed(@Body() body: NewsFeedDto) {
    if (!(this.provider instanceof MockNewsProvider)) throw new AppError('NOT_FOUND');
    const items = body.items.map((i) => ({ title: i.title, link: i.link, summary: i.description ?? '', publishedAt: i.publishedAt ?? null, ...(i.content ? { content: i.content } : {}) }));
    if (!this.provider.setFeed(body.source, items, body.error ?? null)) throw new AppError('NOT_FOUND');
    return { ok: true };
  }

  /** Every article page asked for since the last reset. */
  @Get('content-calls')
  contentCalls() {
    if (!(this.pages instanceof MockArticleProvider)) throw new AppError('NOT_FOUND');
    return { urls: this.pages.calls() };
  }
}
