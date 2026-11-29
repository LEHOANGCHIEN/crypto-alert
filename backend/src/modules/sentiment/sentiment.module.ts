import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import { MockSourceControl } from '../sources/mock-source-control';
import { AlternativeMeProvider } from './providers/alternative-me/alternative-me.provider';
import { MockSentimentProvider } from './providers/mock/mock-sentiment.provider';
import { SentimentController } from './sentiment.controller';
import { SentimentService } from './sentiment.service';
import { SENTIMENT_PROVIDER, type SentimentProvider } from './sentiment.types';

@Module({
  controllers: [SentimentController],
  providers: [
    SentimentService,
    {
      provide: SENTIMENT_PROVIDER,
      inject: [ConfigService, MockSourceControl],
      useFactory: (config: ConfigService<Env, true>, control: MockSourceControl): SentimentProvider =>
        config.get('SENTIMENT_PROVIDER', { infer: true }) === 'mock' ? new MockSentimentProvider(control) : new AlternativeMeProvider(),
    },
  ],
  exports: [SentimentService],
})
export class SentimentModule {}
