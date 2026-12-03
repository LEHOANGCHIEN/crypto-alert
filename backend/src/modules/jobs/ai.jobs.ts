import { Injectable } from '@nestjs/common';
import { CoinTranslationService } from '../ai/coin-translation.service';
import { NewsEmbedService } from '../news/news-embed.service';
import { NewsEnrichService } from '../news/news-enrich.service';
import type { Job } from './job';
import { JobsService } from './jobs.service';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/** Vietnamese title, summaries, sentiment and coins: ≤ 20 articles per run, each content once (docs/AI.md §4). */
@Injectable()
export class AiNewsEnrichJob implements Job {
  readonly name = 'ai-news-enrich';
  readonly intervalMs = 5 * MINUTE_MS;
  readonly source = null;
  constructor(
    private readonly enrich: NewsEnrichService,
    jobs: JobsService,
  ) {
    jobs.register(this);
  }
  isStale() {
    return this.enrich.hasWork();
  }
  async run() {
    await this.enrich.run();
  }
}

/** Article embeddings: ≤ 50 per run, each content once (docs/AI.md §6). */
@Injectable()
export class AiEmbedJob implements Job {
  readonly name = 'ai-embed';
  readonly intervalMs = 5 * MINUTE_MS;
  readonly source = null;
  constructor(
    private readonly embed: NewsEmbedService,
    jobs: JobsService,
  ) {
    jobs.register(this);
  }
  isStale() {
    return this.embed.hasWork();
  }
  async run() {
    await this.embed.run();
  }
}

/** Vietnamese coin descriptions: ≤ 10 coins per hour, each English text once (docs/AI.md §5). */
@Injectable()
export class AiCoinTranslateJob implements Job {
  readonly name = 'ai-coin-translate';
  readonly intervalMs = HOUR_MS;
  readonly source = null;
  constructor(
    private readonly translations: CoinTranslationService,
    jobs: JobsService,
  ) {
    jobs.register(this);
  }
  isStale() {
    return this.translations.hasWork();
  }
  async run() {
    await this.translations.run();
  }
}
