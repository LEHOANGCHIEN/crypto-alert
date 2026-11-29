import { Inject, Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { AppError } from '../../common/app-error';
import type { Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { SourceStatusRegistry } from '../sources/source-status.registry';
import { errorCode } from '../sources/source.types';
import { TestResetRegistry } from '../sources/test-reset.registry';
import { DERIVATIVES_PROVIDER, isPerpUsdt, RATIO_SYMBOLS, TRACKED_CONTRACTS, type DerivativesProvider, type ForceOrder } from './derivatives.types';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const FLUSH_MS = 5_000;
const KEEP_DAYS = 35;
const OI_CONCURRENCY = 4;
const OI_SPACING_MS = 100;

export type DerivativesSummary = {
  openInterestUsd: number | null;
  contractsTracked: number;
  avgFundingRate: number | null;
  liquidations24h: { longUsd: number; shortUsd: number; sampled: true } | null;
  longShortRatio: { BTCUSDT: number | null; ETHUSDT: number | null };
  updatedAt: string | null;
};

type Bucket = { symbol: string; hourStart: Date; longUsd: number; shortUsd: number };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Funding, open interest and long/short ratio live in memory (refreshed by jobs); liquidations are summed into hourly
 * buckets in `liquidation_buckets` (docs/DATA-SOURCES.md §2). Request handlers only read.
 */
@Injectable()
export class DerivativesService implements OnModuleInit, OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Derivatives');
  private funding = new Map<string, number>();
  private markPrice = new Map<string, number>();
  private oiUsd = new Map<string, number>();
  private ratios: Record<(typeof RATIO_SYMBOLS)[number], number | null> = { BTCUSDT: null, ETHUSDT: null };
  private fundingAt: number | null = null;
  private tickersAt: number | null = null;
  private pending = new Map<string, Bucket>();
  private flushTimer: NodeJS.Timeout | null = null;
  private unsubscribe: (() => void) | null = null;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(DERIVATIVES_PROVIDER) private readonly provider: DerivativesProvider,
    private readonly registry: SourceStatusRegistry,
    private readonly resets: TestResetRegistry,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onModuleInit(): void {
    this.registry.registerCacheClearer('derivatives', async () => {
      this.clearMemory();
      await this.prisma.liquidationBucket.deleteMany();
    });
    this.resets.register(async () => {
      this.clearMemory();
      await this.refreshFunding();
      await this.refreshTickers();
    });
  }

  onApplicationBootstrap(): void {
    // The real stream only runs with jobs enabled (tests and CI never open a connection to Binance); the mock always listens.
    if (this.config.get('JOBS_ENABLED', { infer: true }) || this.provider.name === 'mock') {
      this.unsubscribe = this.provider.subscribeLiquidations((o) => this.onLiquidation(o));
    }
    this.flushTimer = setInterval(() => void this.flush().catch((e) => this.logger.warn(`liquidation flush failed: ${(e as Error).message}`)), FLUSH_MS);
    this.flushTimer.unref();
  }

  async onApplicationShutdown(): Promise<void> {
    this.unsubscribe?.();
    if (this.flushTimer) clearInterval(this.flushTimer);
    await this.flush().catch(() => undefined);
  }

  private clearMemory(): void {
    this.funding = new Map();
    this.markPrice = new Map();
    this.oiUsd = new Map();
    this.ratios = { BTCUSDT: null, ETHUSDT: null };
    this.fundingAt = this.tickersAt = null;
    this.pending = new Map();
  }

  // ---------------------------------------------------------------- reads

  /** True when no usable data was ever loaded (→ SOURCE_UNAVAILABLE). */
  private get empty(): boolean {
    return this.funding.size === 0 && this.oiUsd.size === 0;
  }

  async summary(): Promise<DerivativesSummary> {
    if (this.empty) throw new AppError('SOURCE_UNAVAILABLE');
    const liq = await this.liquidationsSince24h();
    let longUsd = 0;
    let shortUsd = 0;
    for (const v of liq.values()) {
      longUsd += v.longUsd;
      shortUsd += v.shortUsd;
    }
    const tracked = [...this.oiUsd.keys()];
    const rates = (tracked.length > 0 ? tracked : [...this.funding.keys()]).map((s) => this.funding.get(s)).filter((v): v is number => v !== undefined);
    return {
      openInterestUsd: this.oiUsd.size > 0 ? [...this.oiUsd.values()].reduce((a, b) => a + b, 0) : null,
      contractsTracked: this.oiUsd.size,
      avgFundingRate: rates.length > 0 ? rates.reduce((a, b) => a + b, 0) / rates.length : null,
      liquidations24h: { longUsd, shortUsd, sampled: true },
      longShortRatio: { ...this.ratios },
      updatedAt: this.tickersAt === null ? (this.fundingAt === null ? null : new Date(this.fundingAt).toISOString()) : new Date(this.tickersAt).toISOString(),
    };
  }

  /** For the screener: funding rate and open interest (USD) of a perp that has the same symbol as the spot pair, else null. */
  fundingRate(symbol: string): number | null {
    return this.funding.get(symbol) ?? null;
  }

  openInterestUsd(symbol: string): number | null {
    return this.oiUsd.get(symbol) ?? null;
  }

  /** Sampled liquidations (long + short USD) of the last 24 h by symbol. */
  async liquidations24hBySymbol(): Promise<Map<string, number>> {
    const rows = await this.liquidationsSince24h();
    return new Map([...rows.entries()].map(([s, v]) => [s, v.longUsd + v.shortUsd]));
  }

  private async liquidationsSince24h(): Promise<Map<string, { longUsd: number; shortUsd: number }>> {
    await this.flush();
    const since = new Date(Math.floor((Date.now() - DAY_MS) / HOUR_MS) * HOUR_MS);
    const rows = await this.prisma.liquidationBucket.groupBy({ by: ['symbol'], where: { hourStart: { gte: since } }, _sum: { longUsd: true, shortUsd: true } });
    return new Map(rows.map((r) => [r.symbol, { longUsd: Number(r._sum.longUsd ?? 0), shortUsd: Number(r._sum.shortUsd ?? 0) }]));
  }

  // ---------------------------------------------------------------- staleness (boot catch-up)

  fundingAgeMs(): number {
    return this.fundingAt === null ? Infinity : Date.now() - this.fundingAt;
  }

  tickersAgeMs(): number {
    return this.tickersAt === null ? Infinity : Date.now() - this.tickersAt;
  }

  // ---------------------------------------------------------------- refreshes (jobs; never throw)

  private async guarded(key: string, fn: () => Promise<void>): Promise<void> {
    try {
      await fn();
      this.registry.success('derivatives', new Date(), key);
    } catch (e) {
      this.registry.failure('derivatives', e, !this.empty, key);
      this.logger.warn(`${key} failed (${errorCode(e)})`);
    }
  }

  refreshFunding(): Promise<void> {
    return this.guarded('derivatives-funding', () => this.loadPremiumIndex());
  }

  private async loadPremiumIndex(): Promise<void> {
    const items = (await this.provider.getPremiumIndex()).filter((i) => isPerpUsdt(i.symbol));
    if (items.length === 0) throw new Error('INVALID_RESPONSE');
    this.funding = new Map(items.map((i) => [i.symbol, i.fundingRate]));
    this.markPrice = new Map(items.map((i) => [i.symbol, i.markPrice]));
    this.fundingAt = Date.now();
  }

  /** 24h futures tickers → top 100 perps by quote volume → their open interest (USD) + BTC/ETH long/short ratio. */
  refreshTickers(): Promise<void> {
    return this.guarded('derivatives-tickers', async () => {
      const tickers = (await this.provider.getFuturesTickers()).filter((t) => isPerpUsdt(t.symbol)).sort((a, b) => b.quoteVolume - a.quoteVolume).slice(0, TRACKED_CONTRACTS);
      if (tickers.length === 0) throw new Error('INVALID_RESPONSE');
      if (this.markPrice.size === 0) await this.loadPremiumIndex(); // open interest in USD needs the mark prices
      const oi = new Map<string, number>();
      let lastError: unknown = null;
      const queue = tickers.map((t) => t.symbol);
      const worker = async () => {
        for (let s = queue.shift(); s !== undefined; s = queue.shift()) {
          try {
            const qty = await this.provider.getOpenInterest(s);
            const mark = this.markPrice.get(s);
            if (mark !== undefined) oi.set(s, qty * mark);
          } catch (e) {
            lastError = e;
          }
          if (this.provider.name !== 'mock') await sleep(OI_SPACING_MS);
        }
      };
      await Promise.all(Array.from({ length: OI_CONCURRENCY }, worker));
      if (oi.size === 0) throw lastError ?? new Error('INVALID_RESPONSE');
      const ratios: Record<(typeof RATIO_SYMBOLS)[number], number | null> = { BTCUSDT: null, ETHUSDT: null };
      for (const s of RATIO_SYMBOLS) ratios[s] = await this.provider.getLongShortRatio(s).catch(() => this.ratios[s]);
      this.oiUsd = oi;
      this.ratios = ratios;
      this.tickersAt = Date.now();
    });
  }

  // ---------------------------------------------------------------- liquidations

  private onLiquidation(o: ForceOrder): void {
    if (!isPerpUsdt(o.symbol) || !(o.usd > 0)) return;
    const hourStart = new Date(Math.floor(o.at / HOUR_MS) * HOUR_MS);
    const key = `${o.symbol}|${hourStart.getTime()}`;
    const b = this.pending.get(key) ?? { symbol: o.symbol, hourStart, longUsd: 0, shortUsd: 0 };
    // A SELL force order closes a long position, a BUY a short.
    if (o.side === 'SELL') b.longUsd += o.usd;
    else b.shortUsd += o.usd;
    this.pending.set(key, b);
  }

  /** Writes the in-memory sums into the hourly buckets (also called before every read, so the totals are current). */
  async flush(): Promise<void> {
    if (this.pending.size === 0) return;
    const batch = [...this.pending.values()];
    this.pending = new Map();
    try {
      // One transaction: either the whole batch is committed or nothing is, so a retry can never double-count.
      await this.prisma.$transaction(
        batch.map(
          (b) => this.prisma.$executeRaw(Prisma.sql`
          INSERT INTO liquidation_buckets (symbol, hour_start, long_usd, short_usd) VALUES (${b.symbol}, ${b.hourStart}, ${b.longUsd}, ${b.shortUsd})
          ON CONFLICT (symbol, hour_start) DO UPDATE SET long_usd = liquidation_buckets.long_usd + EXCLUDED.long_usd, short_usd = liquidation_buckets.short_usd + EXCLUDED.short_usd`),
        ),
      );
    } catch (e) {
      // Nothing was committed: put the batch back unchanged (merged with events that arrived meanwhile); the next flush retries.
      for (const b of batch) {
        const cur = this.pending.get(`${b.symbol}|${b.hourStart.getTime()}`);
        if (cur) {
          cur.longUsd += b.longUsd;
          cur.shortUsd += b.shortUsd;
        } else this.pending.set(`${b.symbol}|${b.hourStart.getTime()}`, b);
      }
      throw e;
    }
  }

  /** Daily job: buckets older than 35 days are deleted. */
  async cleanup(): Promise<void> {
    await this.prisma.liquidationBucket.deleteMany({ where: { hourStart: { lt: new Date(Date.now() - KEEP_DAYS * DAY_MS) } } });
  }
}
