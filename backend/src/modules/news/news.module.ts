import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import { AiModule } from '../ai/ai.module';
import { AuthModule } from '../auth/auth.module';
import { RateLimitModule } from '../rate-limit/rate-limit.module';
import { CatalogModule } from '../catalog/catalog.module';
import { MockSourceControl } from '../sources/mock-source-control';
import { ARTICLE_PAGE_PROVIDER, type ArticlePageProvider } from './article-page.types';
import { NewsContentService } from './news-content.service';
import { NewsEmbedService } from './news-embed.service';
import { NewsEnrichService } from './news-enrich.service';
import { NewsIngestService } from './news-ingest.service';
import { NewsMaintenanceService } from './news-maintenance.service';
import { NewsVectorRepository } from './news-vector.repository';
import { NewsController } from './news.controller';
import { NewsTranslateService } from './news-translate.service';
import { NewsService } from './news.service';
import { NEWS_PROVIDER, type NewsProvider } from './news.types';
import { MockArticleProvider } from './providers/mock/mock-article.provider';
import { MockNewsProvider } from './providers/mock/mock-news.provider';
import { OffArticleProvider } from './providers/off-article.provider';
import { RssNewsProvider } from './providers/rss/rss.provider';
import { WebArticleProvider } from './providers/web/web-article.provider';

@Module({
  imports: [AiModule, AuthModule, CatalogModule, RateLimitModule],
  controllers: [NewsController],
  providers: [
    NewsIngestService,
    NewsContentService,
    NewsEnrichService,
    NewsEmbedService,
    NewsVectorRepository,
    NewsService,
    NewsTranslateService,
    NewsMaintenanceService,
    {
      provide: NEWS_PROVIDER,
      inject: [ConfigService, MockSourceControl],
      useFactory: (config: ConfigService<Env, true>, control: MockSourceControl): NewsProvider =>
        config.get('NEWS_PROVIDER', { infer: true }) === 'mock' ? new MockNewsProvider(control) : new RssNewsProvider(config.get('APP_PUBLIC_URL', { infer: true })),
    },
    {
      provide: ARTICLE_PAGE_PROVIDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): ArticlePageProvider => {
        const mode = config.get('NEWS_FULLTEXT', { infer: true });
        if (mode === 'mock') return new MockArticleProvider();
        return mode === 'off' ? new OffArticleProvider() : new WebArticleProvider(config.get('APP_PUBLIC_URL', { infer: true }));
      },
    },
  ],
  exports: [NewsService, NewsIngestService, NewsContentService, NewsEnrichService, NewsEmbedService, NEWS_PROVIDER, ARTICLE_PAGE_PROVIDER],
})
export class NewsModule {}
