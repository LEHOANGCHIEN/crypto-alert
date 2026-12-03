import { Injectable } from '@nestjs/common';
import { CoinTranslationService } from '../ai/coin-translation.service';
import type { Job } from './job';
import { JobsService } from './jobs.service';

const HOUR_MS = 3_600_000;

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
