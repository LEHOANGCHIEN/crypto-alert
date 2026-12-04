import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { stripAngleBrackets } from '../../common/plain-text';
import { sha256 } from '../../common/sha256';
import { PrismaService } from '../../prisma/prisma.service';
import { SourceError } from '../sources/source.types';
import { aiFailure, AiService } from './ai.service';
import { CoinTranslation, coinTranslateRequest, maxTranslationLength } from './coin-translate.prompt';
import { INVALID_RESPONSE } from './llm-json';

export const TRANSLATIONS_PER_RUN = 10;
export const TRANSLATION_MAX_ATTEMPTS = 3;

export type TranslationRun = { translated: number; failed: number; stoppedBy: string | null };
type Due = { coingeckoId: string; description: string };

/**
 * Vietnamese coin descriptions, translated once per English text (docs/AI.md §5). A row belongs to the English text whose SHA-256
 * it stores; readers ignore it when the current English text has another hash.
 */
@Injectable()
export class CoinTranslationService {
  private readonly log = new Logger('CoinTranslation');

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
  ) {}

  /** English text, no CoinGecko Vietnamese text, and no translation of exactly this text yet (≤ 3 attempts per text); best rank first. */
  due(limit: number): Promise<Due[]> {
    return this.prisma.$queryRaw<Due[]>(Prisma.sql`
      SELECT p.coingecko_id AS "coingeckoId", p.description
      FROM coin_profiles p
      JOIN coin_catalog c ON c.coingecko_id = p.coingecko_id
      LEFT JOIN coin_description_translations t
        ON t.coingecko_id = p.coingecko_id AND t.source_hash = encode(sha256(convert_to(p.description, 'UTF8')), 'hex')
      WHERE COALESCE(p.description, '') <> '' AND COALESCE(p.description_vi, '') = ''
        AND (t.coingecko_id IS NULL OR (t.translated_at IS NULL AND t.attempts < ${TRANSLATION_MAX_ATTEMPTS}))
      ORDER BY c.market_cap_rank ASC NULLS LAST, p.coingecko_id
      LIMIT ${limit}`);
  }

  async hasWork(): Promise<boolean> {
    return this.ai.isEnabled('llm:coin-translate') && (await this.due(1)).length > 0;
  }

  /** Job `ai-coin-translate` and the backfill command. One request per coin; an outage or a used-up budget ends the run. */
  async run(limit = TRANSLATIONS_PER_RUN): Promise<TranslationRun> {
    const result: TranslationRun = { translated: 0, failed: 0, stoppedBy: null };
    if (!this.ai.isEnabled('llm:coin-translate')) return result;
    for (const coin of await this.due(limit)) {
      try {
        const answer = await this.ai.generate(coinTranslateRequest(coin.description), CoinTranslation);
        const text = stripAngleBrackets(answer.text);
        if (text === '' || text.length > maxTranslationLength(coin.description)) throw new SourceError(INVALID_RESPONSE);
        await this.save(coin, text, null);
        result.translated += 1;
      } catch (e) {
        if (!(e instanceof SourceError)) throw e; // a database error is not an attempt
        const failure = aiFailure(e);
        if (failure.kind === 'stop') {
          result.stoppedBy = failure.code;
          break;
        }
        await this.save(coin, null, failure.code);
        result.failed += 1;
      }
    }
    if (result.translated > 0 || result.failed > 0 || result.stoppedBy !== null) this.log.log(JSON.stringify(result));
    return result;
  }

  /** Attempts are counted per English text: a row of an older text starts again at 1. */
  private async save(coin: Due, text: string | null, error: string | null): Promise<void> {
    const { coingeckoId } = coin;
    const sourceHash = sha256(coin.description);
    const old = await this.prisma.coinDescriptionTranslation.findUnique({ where: { coingeckoId }, select: { sourceHash: true, attempts: true } });
    const data = {
      sourceHash,
      text: text ?? '',
      model: this.ai.model,
      attempts: (old?.sourceHash === sourceHash ? old.attempts : 0) + 1,
      lastError: error,
      translatedAt: text === null ? null : new Date(),
    };
    await this.prisma.coinDescriptionTranslation.upsert({ where: { coingeckoId }, create: { coingeckoId, ...data }, update: data });
  }
}
