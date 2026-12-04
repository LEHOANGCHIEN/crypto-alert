import { Injectable, Logger } from '@nestjs/common';
import { AI_BUDGET_EXHAUSTED, aiFailure, AiService } from '../ai/ai.service';
import { toVectorLiteral } from '../ai/query-cache.repository';
import { SourceError } from '../sources/source.types';
import { NewsVectorRepository } from './news-vector.repository';

export const EMBED_PER_RUN = 50;
export const EMBED_BATCH = 25;

export type EmbedRun = { embedded: number; stoppedBy: string | null };

/** Embeddings of title + source summary, once per content (docs/AI.md §6). */
@Injectable()
export class NewsEmbedService {
  private readonly log = new Logger('NewsEmbed');

  constructor(
    private readonly vectors: NewsVectorRepository,
    private readonly ai: AiService,
  ) {}

  async hasWork(): Promise<boolean> {
    return this.ai.isEnabled('llm:embed') && (await this.vectors.due(1)).length > 0;
  }

  /** Job `ai-embed`. The budget counts texts, so a batch is never larger than what is left today. Any failure ends the run. */
  async run(): Promise<EmbedRun> {
    const result: EmbedRun = { embedded: 0, stoppedBy: null };
    if (!this.ai.isEnabled('llm:embed')) return result;
    const due = await this.vectors.due(EMBED_PER_RUN);
    while (due.length > 0) {
      const batch = due.splice(0, Math.min(EMBED_BATCH, await this.ai.remaining('llm:embed')));
      if (batch.length === 0) {
        result.stoppedBy = AI_BUDGET_EXHAUSTED;
        break;
      }
      try {
        const vectors = await this.ai.embed(batch.map((a) => `${a.title}\n${a.sourceSummary}`), 'document');
        for (const [i, a] of batch.entries()) if (await this.vectors.save(a.id, a.contentHash, toVectorLiteral(vectors[i]))) result.embedded += 1;
      } catch (e) {
        if (!(e instanceof SourceError)) throw e;
        result.stoppedBy = aiFailure(e).code;
        break;
      }
    }
    if (result.embedded > 0 || result.stoppedBy !== null) this.log.log(JSON.stringify(result));
    return result;
  }
}
