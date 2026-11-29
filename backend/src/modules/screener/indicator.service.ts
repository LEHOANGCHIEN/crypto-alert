import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { MARKET_DATA_PROVIDER, type MarketDataProvider } from '../market/providers/market-data-provider.interface';
import { SymbolRegistry } from '../market/symbol-registry';
import { TestResetRegistry } from '../sources/test-reset.registry';
import { technicalRating } from './rating';
import { ScreenerService } from './screener.service';

const CONCURRENCY = 2;
const SPACING_MS = 100;
const DAILY_LIMIT = 1000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Hourly technical indicators of every TRADING USDT pair from 1d klines (SPEC §4.2), stored in `indicator_snapshots`. */
@Injectable()
export class IndicatorService implements OnModuleInit {
  private readonly logger = new Logger('Indicators');

  constructor(
    private readonly prisma: PrismaService,
    @Inject(MARKET_DATA_PROVIDER) private readonly market: MarketDataProvider,
    private readonly symbols: SymbolRegistry,
    private readonly resets: TestResetRegistry,
    private readonly config: ConfigService<Env, true>,
    private readonly screener: ScreenerService,
  ) {}

  onModuleInit(): void {
    // POST /test/reset: the mock klines are recomputed into the table.
    this.resets.register(() => this.refresh());
  }

  async ageMs(): Promise<number> {
    const row = await this.prisma.indicatorSnapshot.findFirst({ orderBy: { computedAt: 'desc' } });
    return row ? Date.now() - row.computedAt.getTime() : Infinity;
  }

  /** One pair: fetch 1d klines, compute, upsert. */
  async computeOne(symbol: string): Promise<void> {
    const candles = await this.market.getKlines(symbol, '1d', { limit: DAILY_LIMIT });
    const r = technicalRating(candles);
    const data = { computedAt: new Date(), rsi14: r.rsi14, sma50: r.sma50, sma200: r.sma200, maScore: r.maScore, oscScore: r.oscScore, rating: r.rating, maRating: r.maRating, oscRating: r.oscRating, high52w: r.high52w, low52w: r.low52w };
    await this.prisma.indicatorSnapshot.upsert({ where: { symbol }, create: { symbol, ...data }, update: data });
  }

  /** All pairs, concurrency 2 and ≥ 100 ms between calls (no spacing for the mock); a failing pair keeps its old row. Never throws. */
  async refresh(): Promise<void> {
    let list;
    try {
      list = await this.symbols.list();
    } catch (e) {
      this.logger.warn(`indicators skipped: ${(e as Error).message}`);
      return;
    }
    const spacing = this.config.get('MARKET_DATA_PROVIDER', { infer: true }) === 'mock' ? 0 : SPACING_MS;
    const queue = list.map((s) => s.symbol);
    let failed = 0;
    const worker = async () => {
      for (let s = queue.shift(); s !== undefined; s = queue.shift()) {
        try {
          await this.computeOne(s);
        } catch (e) {
          failed++;
          if (failed <= 3) this.logger.warn(`indicators of ${s} failed: ${(e as Error).message}`);
        }
        if (spacing > 0) await sleep(spacing);
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    this.screener.invalidate();
    if (failed > 0) this.logger.warn(`indicators: ${failed} of ${list.length} pairs failed`);
  }
}
