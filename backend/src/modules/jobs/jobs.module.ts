import { Global, Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AiModule } from '../ai/ai.module';
import { ScreenerModule } from '../screener/screener.module';
import { DerivativesModule } from '../derivatives/derivatives.module';
import { NewsModule } from '../news/news.module';
import { ModerationModule } from '../community/moderation.module';
import { CatalogModule } from '../catalog/catalog.module';
import { SentimentModule } from '../sentiment/sentiment.module';
import { AiCoinTranslateJob, AiEmbedJob, AiModerateJob, AiNewsEnrichJob } from './ai.jobs';
import { CatalogCategoriesJob, CatalogCategoryMembersJob, CatalogGlobalJob, CatalogMarkets1Job, CatalogMarkets2Job, CatalogTrendingJob, CoinMarketCapHistoryJob, CoinProfilesJob } from './catalog.jobs';
import { DerivativesDailyJob, DerivativesFundingJob, DerivativesTickersJob, LiquidationsCleanupJob } from './derivatives.jobs';
import { ScreenerIndicatorsJob } from './indicators.job';
import { FearGreedJob } from './fear-greed.job';
import { NewsContentJob, NewsIngestJob, NewsRetentionJob } from './news.jobs';
import { JobsService } from './jobs.service';

/** Job runner. One class per job (this folder); each registers itself with `JobsService`. */
@Global()
@Module({
  imports: [ScheduleModule.forRoot(), SentimentModule, CatalogModule, DerivativesModule, ScreenerModule, AiModule, NewsModule, ModerationModule],
  providers: [JobsService, FearGreedJob, CatalogGlobalJob, CatalogMarkets1Job, CatalogMarkets2Job, CatalogCategoriesJob, CatalogCategoryMembersJob, CatalogTrendingJob, CoinProfilesJob, CoinMarketCapHistoryJob, DerivativesFundingJob, DerivativesTickersJob, DerivativesDailyJob, LiquidationsCleanupJob, ScreenerIndicatorsJob, NewsIngestJob, NewsContentJob, NewsRetentionJob, AiNewsEnrichJob, AiEmbedJob, AiCoinTranslateJob, AiModerateJob],
  exports: [JobsService],
})
export class JobsModule {}
