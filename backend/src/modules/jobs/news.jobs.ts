import { Injectable } from '@nestjs/common';
import { QueryEmbeddingService } from '../ai/query-embedding.service';
import { NewsContentService } from '../news/news-content.service';
import { NewsIngestService } from '../news/news-ingest.service';
import { ScreenerParseService } from '../screener/screener-parse.service';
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

/** Full text of new articles, every 5 min, ≤ 20 pages per run (docs/DATA-SOURCES.md §3e). Runs before the AI, which reads it. */
@Injectable()
export class NewsContentJob implements Job {
  readonly name = 'news-content';
  readonly intervalMs = 5 * MINUTE_MS;
  readonly source = 'news' as const;
  constructor(
    private readonly content: NewsContentService,
    jobs: JobsService,
  ) {
    jobs.register(this);
  }
  isStale() {
    return this.content.hasWork();
  }
  async run() {
    await this.content.run();
  }
}

/** Once a day: articles older than 180 days, cached search texts older than 30 days and screener descriptions unused for 30 days are deleted. */
@Injectable()
export class NewsRetentionJob implements Job {
  readonly name = 'news-retention';
  readonly intervalMs = 24 * 60 * MINUTE_MS;
  readonly source = null;
  constructor(
    private readonly ingest: NewsIngestService,
    private readonly queries: QueryEmbeddingService,
    private readonly screenerQueries: ScreenerParseService,
    jobs: JobsService,
  ) {
    jobs.register(this);
  }
  /** Three cheap DELETEs, also at every boot (a process that restarts daily would otherwise never reach the interval). */
  isStale() {
    return Promise.resolve(true);
  }
  async run() {
    await this.ingest.deleteExpired();
    await this.queries.deleteExpired();
    await this.screenerQueries.deleteExpired();
  }
}
