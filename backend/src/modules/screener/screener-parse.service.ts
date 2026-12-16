import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AppError } from '../../common/app-error';
import { sha256 } from '../../common/sha256';
import { PrismaService } from '../../prisma/prisma.service';
import { AI_BUDGET_EXHAUSTED, AI_OFF, AiService } from '../ai/ai.service';
import { DemoQuotaService } from '../demo/demo-quota.service';
import { ResettableThrottlerStorage } from '../rate-limit/rate-limit.module';
import { errorCode, SourceError } from '../sources/source.types';
import { screenerNlAnswer, screenerNlRequest, UNMATCHED_MAX_CHARS, UNMATCHED_MAX_ITEMS, type ScreenerNlAnswer } from './screener-nl.prompt';
import { RATING_VALUES, SINGLE_KEYS, type Filters } from './screener-query';

/** API.md §3.12 `ScreenerQuery`. */
export type ScreenerQuery = { filters: Filters; sort: string; dir: 'asc' | 'desc'; unmatched: string[]; cached: boolean };
type Stored = Omit<ScreenerQuery, 'cached'>;

/** Bucket `screener-parse` (decision §2): requests that reach the provider, per user and hour; cache hits are not counted. */
export const SCREENER_PARSES_PER_HOUR = 20;
const HOUR = 3_600_000;
/** Rows unused for 30 days are deleted by the `news-retention` job (decision §1). */
export const SCREENER_NL_CACHE_DAYS = 30;

/** SHA-256 of the trimmed, lower-cased, whitespace-collapsed text: the text itself is never stored. */
export const screenerQueryHash = (text: string): string => sha256(text.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' '));

/** The answer as we serve it: canonical key and rating order, default sort, `unmatched` cleaned (no `<>`, ≤ 5 × 80 characters). */
export function toScreenerQuery(a: ScreenerNlAnswer): Stored {
  const filters: Filters = {};
  for (const k of SINGLE_KEYS) if (a[k] !== undefined) (filters as Record<string, unknown>)[k] = a[k];
  if (a.rating && a.rating.length > 0) filters.rating = RATING_VALUES.filter((r) => a.rating!.includes(r));
  const unmatched = (a.unmatched ?? [])
    .map((u) => Array.from(u.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim()).slice(0, UNMATCHED_MAX_CHARS).join('').trim())
    .filter((u) => u !== '')
    .slice(0, UNMATCHED_MAX_ITEMS);
  return { filters, sort: a.sort ?? 'marketCap', dir: a.dir ?? 'desc', unmatched };
}

/**
 * `POST /screener/parse` (decision §6): a cached description costs nothing; a new one is one `generateJson` request of task
 * `screener-nl` (high priority in the generate queue), checked, then cached. Identical texts that arrive together share one call.
 */
@Injectable()
export class ScreenerParseService {
  private readonly log = new Logger('ScreenerParse');
  private readonly running = new Map<string, Promise<Stored>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly limits: ResettableThrottlerStorage,
    private readonly demoQuota: DemoQuotaService,
  ) {}

  async parse(userId: number, text: string): Promise<ScreenerQuery> {
    if (!this.ai.isEnabled('llm:screener-nl')) throw new AppError('ASSISTANT_OFF');
    const giveBack = await this.demoQuota.reserve(userId, 'screener', new Date()); // the demo account: 5 a day, cached answers included
    try {
      return await this.answer(userId, text);
    } catch (e) {
      await giveBack();
      throw e;
    }
  }

  private async answer(userId: number, text: string): Promise<ScreenerQuery> {
    const hash = screenerQueryHash(text);
    const hit = await this.prisma.screenerNlCache.findUnique({ where: { queryHash: hash }, select: { result: true } });
    if (hit) {
      await this.prisma.screenerNlCache.update({ where: { queryHash: hash }, data: { lastUsedAt: new Date() } });
      return { ...(hit.result as Stored), cached: true };
    }
    let flight = this.running.get(hash);
    if (!flight) {
      const { isBlocked, timeToExpire } = await this.limits.increment(`screener-parse:${userId}`, HOUR, SCREENER_PARSES_PER_HOUR);
      if (isBlocked) throw new AppError('RATE_LIMITED', undefined, timeToExpire);
      flight = this.running.get(hash) ?? this.fresh(hash, text).finally(() => this.running.delete(hash));
      this.running.set(hash, flight);
    }
    return { ...(await flight), cached: false };
  }

  /** Part of the `news-retention` job. */
  async deleteExpired(now = new Date()): Promise<number> {
    const before = new Date(now.getTime() - SCREENER_NL_CACHE_DAYS * 86_400_000);
    return (await this.prisma.screenerNlCache.deleteMany({ where: { lastUsedAt: { lt: before } } })).count;
  }

  private async fresh(hash: string, text: string): Promise<Stored> {
    let answer: ScreenerNlAnswer;
    try {
      answer = await this.ai.generate(screenerNlRequest(text), screenerNlAnswer);
    } catch (e) {
      if (!(e instanceof SourceError)) throw e;
      const code = errorCode(e);
      this.log.log(JSON.stringify({ task: 'screener-nl', result: code }));
      if (code === AI_OFF) throw new AppError('ASSISTANT_OFF');
      throw new AppError(code === AI_BUDGET_EXHAUSTED ? 'AI_BUDGET_EXHAUSTED' : 'AI_UNAVAILABLE');
    }
    const result = toScreenerQuery(answer);
    await this.prisma.screenerNlCache.upsert({
      where: { queryHash: hash },
      create: { queryHash: hash, result: result as unknown as Prisma.InputJsonValue, model: this.ai.model.slice(0, 60) },
      update: { lastUsedAt: new Date() },
    });
    return result;
  }
}
