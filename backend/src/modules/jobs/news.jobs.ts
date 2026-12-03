import { Injectable } from '@nestjs/common';
import { NewsIngestService } from '../news/news-ingest.service';
import type { Job } from './job';
import { JobsService } from './jobs.service';

const MINUTE_MS = 60_000;

/** All news feeds, every 15 min (docs/DATA-SOURCES.md §3e). */
@Injectable()
export class NewsIngestJob implements Job {
  readonly name = 'news-ingest';
  readonly intervalMs = 15 * MINUTE_MS;
  readonly source = 'news' as const;
  constructor(
    private readonly ingest: NewsIngestService,
    jobs: JobsService,
  ) {
    jobs.register(this);
  }
  async isStale() {
    return (await this.ingest.ageMs()) > this.intervalMs;
  }
  async run() {
    await this.ingest.run();
  }
}

/** Articles older than 180 days are deleted once a day. */
@Injectable()
export class NewsRetentionJob implements Job {
  readonly name = 'news-retention';
  readonly intervalMs = 24 * 60 * MINUTE_MS;
  readonly source = null;
  constructor(
    private readonly ingest: NewsIngestService,
    jobs: JobsService,
  ) {
    jobs.register(this);
  }
  /** One cheap DELETE, also at every boot (a process that restarts daily would otherwise never reach the interval). */
  isStale() {
    return Promise.resolve(true);
  }
  async run() {
    await this.ingest.deleteExpired();
  }
}
