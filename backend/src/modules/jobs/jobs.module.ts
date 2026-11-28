import { Global, Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { CatalogModule } from '../catalog/catalog.module';
import { SentimentModule } from '../sentiment/sentiment.module';
import { CatalogCategoriesJob, CatalogCategoryMembersJob, CatalogGlobalJob, CatalogMarkets1Job, CatalogMarkets2Job, CatalogTrendingJob } from './catalog.jobs';
import { FearGreedJob } from './fear-greed.job';
import { JobsService } from './jobs.service';

/** Job runner. One class per job (this folder); each registers itself with `JobsService`. */
@Global()
@Module({
  imports: [ScheduleModule.forRoot(), SentimentModule, CatalogModule],
  providers: [JobsService, FearGreedJob, CatalogGlobalJob, CatalogMarkets1Job, CatalogMarkets2Job, CatalogCategoriesJob, CatalogCategoryMembersJob, CatalogTrendingJob],
  exports: [JobsService],
})
export class JobsModule {}
