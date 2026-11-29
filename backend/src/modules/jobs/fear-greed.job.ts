import { Injectable } from '@nestjs/common';
import type { Job } from './job';
import { JobsService } from './jobs.service';
import { SentimentService } from '../sentiment/sentiment.service';

const HOUR_MS = 3_600_000;

/** alternative.me Fear & Greed, every 60 min (docs/DATA-SOURCES.md §3). At boot it runs only if today's value is missing. */
@Injectable()
export class FearGreedJob implements Job {
  readonly name = 'sentiment-fear-greed';
  readonly intervalMs = HOUR_MS;
  readonly source = 'sentiment' as const;

  constructor(
    private readonly sentiment: SentimentService,
    jobs: JobsService,
  ) {
    jobs.register(this);
  }

  async isStale(): Promise<boolean> {
    return !(await this.sentiment.isCurrent());
  }

  run(): Promise<void> {
    return this.sentiment.refresh();
  }
}
