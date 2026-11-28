import { Global, Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { SentimentModule } from '../sentiment/sentiment.module';
import { FearGreedJob } from './fear-greed.job';
import { JobsService } from './jobs.service';

/** Job runner. One class per job (this folder); each registers itself with `JobsService`. */
@Global()
@Module({
  imports: [ScheduleModule.forRoot(), SentimentModule],
  providers: [JobsService, FearGreedJob],
  exports: [JobsService],
})
export class JobsModule {}
