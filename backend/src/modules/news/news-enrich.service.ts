import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { aiFailure, AiService } from '../ai/ai.service';
import { CatalogService } from '../catalog/catalog.service';
import { SourceError } from '../sources/source.types';
import { NewsEnrichAnswer, newsEnrichRequest, validCards, type NewsCard } from './news-enrich.prompt';

export const ENRICH_PER_RUN = 20;
export const ENRICH_BATCH = 5;
export const ENRICH_MAX_ATTEMPTS = 3;

export type EnrichRun = { enriched: number; failed: number; requests: number; stoppedBy: string | null };
type Due = { id: number; title: string; sourceSummary: string; contentHash: string; aiAttempts: number };

/** New articles share requests of five; one that already failed is sent alone, so a bad article cannot fail its neighbours again. */
export function enrichBatches<T extends { aiAttempts: number }>(due: T[]): T[][] {
  const fresh = due.filter((a) => a.aiAttempts === 0);
  const batches: T[][] = [];
  for (let i = 0; i < fresh.length; i += ENRICH_BATCH) batches.push(fresh.slice(i, i + ENRICH_BATCH));
  return [...batches, ...due.filter((a) => a.aiAttempts > 0).map((a) => [a])];
}

/** Ticker or CoinGecko id (any case) → CoinGecko id, only for coins with a Binance USDT pair. A ticker wins over an id. */
export function coinIndex(coins: Iterable<{ coingeckoId: string; symbol: string; marketCapRank: number | null }>): Map<string, string> {
  const ranked = [...coins].sort((a, b) => (b.marketCapRank ?? Infinity) - (a.marketCapRank ?? Infinity)); // best rank last = it wins a shared ticker
  return new Map([...ranked.map((c) => [c.coingeckoId.toLowerCase(), c.coingeckoId] as const), ...ranked.map((c) => [c.symbol.toLowerCase(), c.coingeckoId] as const)]);
}

/** Vietnamese title, vi/en summary, sentiment and coins of every article, produced once per content (docs/AI.md §4). */
@Injectable()
export class NewsEnrichService {
  private readonly log = new Logger('NewsEnrich');

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly catalog: CatalogService,
  ) {}

  /** Newest first: waiting articles, and finished ones whose text no longer has the hash the result was made from. */
  due(limit: number): Promise<Due[]> {
    return this.prisma.$queryRaw<Due[]>(Prisma.sql`
      SELECT id, title, source_summary AS "sourceSummary", content_hash AS "contentHash", ai_attempts::int AS "aiAttempts"
      FROM news_articles
      WHERE ai_attempts < ${ENRICH_MAX_ATTEMPTS} AND (ai_status = 'PENDING' OR (ai_status = 'DONE' AND ai_content_hash IS DISTINCT FROM content_hash))
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit}`);
  }

  async hasWork(): Promise<boolean> {
    return this.ai.isEnabled() && (await this.due(1)).length > 0;
  }

  /** Job `ai-news-enrich`. An outage or a used-up budget ends the run and costs no article an attempt. */
  async run(): Promise<EnrichRun> {
    const result: EnrichRun = { enriched: 0, failed: 0, requests: 0, stoppedBy: null };
    if (!this.ai.isEnabled()) return result;
    const batches = enrichBatches(await this.due(ENRICH_PER_RUN));
    if (batches.length === 0) return result;
    const coins = coinIndex((await this.catalog.byBinanceSymbol()).values());
    for (const batch of batches) {
      try {
        const answer = await this.ai.generate(newsEnrichRequest(batch.map((a) => ({ id: a.id, title: a.title, summary: a.sourceSummary }))), NewsEnrichAnswer);
        result.requests += 1;
        const cards = validCards(answer.items, batch.map((a) => a.id));
        for (const article of batch) {
          const card = cards.get(article.id);
          if (card) await this.save(article, card, coins);
          else await this.countFailure(article);
          result[card ? 'enriched' : 'failed'] += 1;
        }
      } catch (e) {
        if (!(e instanceof SourceError)) throw e; // a database error is not an attempt
        const failure = aiFailure(e);
        if (failure.kind === 'stop') {
          result.stoppedBy = failure.code;
          break;
        }
        result.requests += 1;
        for (const article of batch) await this.countFailure(article);
        result.failed += batch.length;
      }
    }
    this.log.log(JSON.stringify(result));
    return result;
  }

  /** Nothing is written when the feed changed the article while the request was running. */
  private async save(article: Due, card: NewsCard, coins: Map<string, string>): Promise<void> {
    const ids = [...new Set(card.coins.flatMap((c) => coins.get(c.trim().toLowerCase()) ?? []))];
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.newsArticle.updateMany({
        where: { id: article.id, contentHash: article.contentHash },
        data: {
          aiStatus: 'DONE',
          aiAttempts: article.aiAttempts + 1,
          aiContentHash: article.contentHash,
          titleVi: card.titleVi,
          summaryVi: card.summaryVi,
          summaryEn: card.summaryEn,
          sentiment: card.sentiment,
          aiModel: this.ai.model,
          aiAt: new Date(),
        },
      });
      if (count === 0) return;
      await tx.newsArticleCoin.deleteMany({ where: { articleId: article.id } });
      await tx.newsArticleCoin.createMany({ data: ids.map((coingeckoId) => ({ articleId: article.id, coingeckoId })) });
    });
  }

  private async countFailure(article: Due): Promise<void> {
    const aiAttempts = article.aiAttempts + 1;
    await this.prisma.newsArticle.updateMany({
      where: { id: article.id, contentHash: article.contentHash },
      data: { aiAttempts, aiStatus: aiAttempts >= ENRICH_MAX_ATTEMPTS ? 'FAILED' : 'PENDING' },
    });
  }
}
