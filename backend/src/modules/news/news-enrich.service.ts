import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { aiFailure, AiService } from '../ai/ai.service';
import { batches } from '../ai/batches';
import { CUT_OFF, INVALID_JSON } from '../ai/llm-json';
import { CatalogService } from '../catalog/catalog.service';
import { SourceError } from '../sources/source.types';
import { TestResetRegistry } from '../sources/test-reset.registry';
import { aiText } from './article-html';
import { NewsContentService } from './news-content.service';
import { NO_VI_TEXT } from './news-vi-repair';
import { checkCards, NewsEnrichAnswer, newsEnrichRequest, VI_NO_DIACRITICS, type EnrichInput, type NewsCard } from './news-enrich.prompt';

export const ENRICH_PER_RUN = 20;
export const ENRICH_BATCH = 5;
export const ENRICH_MAX_ATTEMPTS = 3;
/** `ai_last_error` VARCHAR(60). */
export const AI_LAST_ERROR_MAX = 60;
/** An answer of a batch that is cut off or not JSON at all says nothing about its articles (news-ai-fixes §2). */
const CUT_OFF_CODES = new Set([CUT_OFF, INVALID_JSON]);
/** An article waits this long for its full text before the publisher's summary is used. */
export const FULL_TEXT_WAIT_MS = 30 * 60_000;

export type EnrichRun = { enriched: number; failed: number; requests: number; stoppedBy: string | null };
type Due = { id: number; title: string; sourceSummary: string; contentHtml: string | null; contentHash: string; aiInputHash: string | null; aiAttempts: number };

const inputOf = (a: Due): EnrichInput => (a.contentHtml === null ? { id: a.id, title: a.title, summary: a.sourceSummary } : { id: a.id, title: a.title, text: aiText(a.contentHtml) });
/** The article as it was when it was sent: nothing is written once the text the AI read has changed. */
const unchanged = (a: Due) => (a.aiInputHash === null ? { id: a.id, aiInputHash: null, contentHash: a.contentHash } : { id: a.id, aiInputHash: a.aiInputHash });

/**
 * New articles in requests of five, except those whose last batch was cut off: they go in requests of the smaller size they were
 * given (half of that batch, down to 1). Articles with a failed attempt go alone, last.
 */
export function enrichBatches<T extends { id: number; aiAttempts: number }>(due: T[], sizes: ReadonlyMap<number, number> = new Map()): T[][] {
  const size = (a: T) => (a.aiAttempts > 0 ? 1 : (sizes.get(a.id) ?? ENRICH_BATCH));
  const bySize = new Map<number, T[]>();
  for (const a of due.filter((a) => a.aiAttempts === 0)) bySize.set(size(a), [...(bySize.get(size(a)) ?? []), a]);
  const fresh = [...bySize].sort(([a], [b]) => b - a).flatMap(([n, group]) => batches(group, n, () => 0));
  return [...fresh, ...due.filter((a) => a.aiAttempts > 0).map((a) => [a])];
}

/** Ticker or CoinGecko id (any case) → CoinGecko id, only for coins with a Binance USDT pair. A ticker wins over an id. */
export function coinIndex(coins: Iterable<{ coingeckoId: string; symbol: string; marketCapRank: number | null }>): Map<string, string> {
  const ranked = [...coins].sort((a, b) => (b.marketCapRank ?? Infinity) - (a.marketCapRank ?? Infinity)); // best rank last = it wins a shared ticker
  return new Map([...ranked.map((c) => [c.coingeckoId.toLowerCase(), c.coingeckoId] as const), ...ranked.map((c) => [c.symbol.toLowerCase(), c.coingeckoId] as const)]);
}

/** Vietnamese title, vi/en summary, key points, sentiment and coins of every article, produced once per text (docs/AI.md §4). */
@Injectable()
export class NewsEnrichService implements OnModuleInit {
  private readonly log = new Logger('NewsEnrich');
  /** Article id → the batch size it gets after a cut-off answer (in memory: a restart only means one more cut-off). */
  private readonly batchSizes = new Map<number, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly catalog: CatalogService,
    private readonly content: NewsContentService,
    private readonly resets: TestResetRegistry,
  ) {}

  onModuleInit(): void {
    this.resets.register(async () => this.batchSizes.clear()); // `POST /test/reset` starts ids from 1 again
  }

  /** Newest first: waiting articles, and finished ones whose text no longer has the hash the result was made from. Not while the full text is still on its way. */
  due(limit: number): Promise<Due[]> {
    const ready = this.content.isEnabled() ? Prisma.sql`AND (content_status IN ('OK', 'UNAVAILABLE') OR fetched_at < ${new Date(Date.now() - FULL_TEXT_WAIT_MS)})` : Prisma.empty;
    return this.prisma.$queryRaw<Due[]>(Prisma.sql`
      SELECT id, title, source_summary AS "sourceSummary", content_html AS "contentHtml", content_hash AS "contentHash", ai_input_hash AS "aiInputHash", ai_attempts::int AS "aiAttempts"
      FROM news_articles
      WHERE ai_attempts < ${ENRICH_MAX_ATTEMPTS} AND (ai_status = 'PENDING' OR (ai_status = 'DONE' AND ai_content_hash IS DISTINCT FROM COALESCE(ai_input_hash, content_hash))) ${ready}
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit}`);
  }

  async hasWork(): Promise<boolean> {
    return this.ai.isEnabled('llm:news-enrich') && (await this.due(1)).length > 0;
  }

  /**
   * Job `ai-news-enrich`. An outage or a used-up budget ends the run and costs no article an attempt. So does a batch whose answer
   * was cut off or is not JSON: its articles are sent in batches of half the size from the next run on (down to 1, where it is the
   * article's own failed attempt).
   */
  async run(): Promise<EnrichRun> {
    const result: EnrichRun = { enriched: 0, failed: 0, requests: 0, stoppedBy: null };
    if (!this.ai.isEnabled('llm:news-enrich')) return result;
    const due = enrichBatches(await this.due(ENRICH_PER_RUN), this.batchSizes);
    if (due.length === 0) return result;
    const coins = coinIndex((await this.catalog.byBinanceSymbol()).values());
    for (const batch of due) {
      const sent = batch.map(inputOf);
      try {
        const answer = await this.ai.generate(newsEnrichRequest(sent), NewsEnrichAnswer);
        result.requests += 1;
        const cards = checkCards(answer.items, sent, this.ai.isMock);
        for (const article of batch) {
          const card = cards.get(article.id)!;
          if (typeof card === 'string') await this.countFailure(article, card);
          else await this.save(article, card, coins);
          result[typeof card === 'string' ? 'failed' : 'enriched'] += 1;
        }
      } catch (e) {
        if (!(e instanceof SourceError)) throw e; // a database error is not an attempt
        const failure = aiFailure(e);
        if (failure.kind === 'stop') {
          result.stoppedBy = failure.code;
          break;
        }
        result.requests += 1;
        if (CUT_OFF_CODES.has(failure.code) && batch.length > 1) {
          for (const article of batch) this.batchSizes.set(article.id, Math.max(1, Math.floor(batch.length / 2)));
          result.stoppedBy = failure.code;
          break;
        }
        for (const article of batch) await this.countFailure(article, failure.code);
        result.failed += batch.length;
      }
    }
    this.log.log(JSON.stringify(result));
    return result;
  }

  private async save(article: Due, card: NewsCard, coins: Map<string, string>): Promise<void> {
    this.batchSizes.delete(article.id);
    const ids = [...new Set(card.coins.flatMap((c) => coins.get(c.trim().toLowerCase()) ?? []))];
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.newsArticle.updateMany({
        where: unchanged(article),
        data: {
          aiStatus: 'DONE',
          aiAttempts: article.aiAttempts + 1,
          aiContentHash: article.aiInputHash ?? article.contentHash,
          aiLastError: null,
          titleVi: card.titleVi,
          summaryVi: card.summaryVi,
          summaryEn: card.summaryEn,
          keyPointsVi: card.keyPointsVi,
          keyPointsEn: card.keyPointsEn,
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

  /**
   * One failed attempt; `code` (+ validation path) stays in `ai_last_error` until the article is enriched. The last attempt failing
   * on diacritics also removes older Vietnamese texts written without them: the English original is shown instead (Phase 8 §6).
   */
  private async countFailure(article: Due, code: string): Promise<void> {
    const aiAttempts = article.aiAttempts + 1;
    this.batchSizes.delete(article.id);
    const failed = aiAttempts >= ENRICH_MAX_ATTEMPTS;
    await this.prisma.newsArticle.updateMany({
      where: unchanged(article),
      data: { aiAttempts, aiStatus: failed ? 'FAILED' : 'PENDING', aiLastError: code.slice(0, AI_LAST_ERROR_MAX), ...(failed && code === VI_NO_DIACRITICS && NO_VI_TEXT) },
    });
  }
}
