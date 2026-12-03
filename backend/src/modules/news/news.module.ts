import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import { AiModule } from '../ai/ai.module';
import { AuthModule } from '../auth/auth.module';
import { CatalogModule } from '../catalog/catalog.module';
import { MockSourceControl } from '../sources/mock-source-control';
import { NewsEmbedService } from './news-embed.service';
import { NewsEnrichService } from './news-enrich.service';
import { NewsIngestService } from './news-ingest.service';
import { NewsVectorRepository } from './news-vector.repository';
import { NewsController } from './news.controller';
import { NewsService } from './news.service';
import { NEWS_PROVIDER, type NewsProvider } from './news.types';
import { MockNewsProvider } from './providers/mock/mock-news.provider';
import { RssNewsProvider } from './providers/rss/rss.provider';

@Module({
  imports: [AiModule, AuthModule, CatalogModule],
  controllers: [NewsController],
  providers: [
    NewsIngestService,
    NewsEnrichService,
    NewsEmbedService,
    NewsVectorRepository,
    NewsService,
    {
      provide: NEWS_PROVIDER,
      inject: [ConfigService, MockSourceControl],
      useFactory: (config: ConfigService<Env, true>, control: MockSourceControl): NewsProvider =>
        config.get('NEWS_PROVIDER', { infer: true }) === 'mock' ? new MockNewsProvider(control) : new RssNewsProvider(config.get('APP_PUBLIC_URL', { infer: true })),
    },
  ],
  exports: [NewsIngestService, NewsEnrichService, NewsEmbedService, NEWS_PROVIDER],
})
export class NewsModule {}
