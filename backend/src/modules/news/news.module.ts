import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import { MockSourceControl } from '../sources/mock-source-control';
import { NewsIngestService } from './news-ingest.service';
import { NEWS_PROVIDER, type NewsProvider } from './news.types';
import { MockNewsProvider } from './providers/mock/mock-news.provider';
import { RssNewsProvider } from './providers/rss/rss.provider';

@Module({
  providers: [
    NewsIngestService,
    {
      provide: NEWS_PROVIDER,
      inject: [ConfigService, MockSourceControl],
      useFactory: (config: ConfigService<Env, true>, control: MockSourceControl): NewsProvider =>
        config.get('NEWS_PROVIDER', { infer: true }) === 'mock' ? new MockNewsProvider(control) : new RssNewsProvider(config.get('APP_PUBLIC_URL', { infer: true })),
    },
  ],
  exports: [NewsIngestService, NEWS_PROVIDER],
})
export class NewsModule {}
