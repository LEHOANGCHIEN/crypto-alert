import { Injectable } from '@nestjs/common';
import { sha256 } from '../../common/sha256';
import { AiService } from './ai.service';
import { QueryCacheRepository, toVectorLiteral, type VectorLiteral } from './query-cache.repository';

export const QUERY_CACHE_DAYS = 30;

/** The only AI call inside a request: the embedding of a search text, made once and cached (docs/AI.md §6). */
@Injectable()
export class QueryEmbeddingService {
  private readonly inFlight = new Map<string, Promise<VectorLiteral>>();

  constructor(
    private readonly ai: AiService,
    private readonly cache: QueryCacheRepository,
  ) {}

  isEnabled(): boolean {
    return this.ai.isEnabled('llm:search');
  }

  /** Throws `SourceError` (off, budget used up, provider error). Identical texts that arrive together share one provider call. */
  async embed(text: string): Promise<VectorLiteral> {
    const query = text.trim().toLowerCase();
    const hash = sha256(query);
    const running = this.inFlight.get(hash);
    if (running) return running;
    const p = this.load(hash, query).finally(() => this.inFlight.delete(hash));
    this.inFlight.set(hash, p);
    return p;
  }

  /** Part of job `news-retention`. */
  deleteExpired(): Promise<number> {
    return this.cache.deleteOlderThan(new Date(Date.now() - QUERY_CACHE_DAYS * 86_400_000));
  }

  private async load(hash: string, query: string): Promise<VectorLiteral> {
    const cached = await this.cache.find(hash);
    if (cached !== null) return cached;
    const [vector] = await this.ai.embed([query], 'query');
    const literal = toVectorLiteral(vector);
    await this.cache.save(hash, literal);
    return literal;
  }
}
