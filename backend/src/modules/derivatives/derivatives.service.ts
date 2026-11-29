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

export type SeriesPoint = { t: number; value: number };
export type LiquidationPoint = { t: number; longUsd: number; shortUsd: number };
/** API.md `SymbolDerivatives` (Phase 7c): everything is read from memory and the DB. */
export type SymbolDerivatives = {
  hasPerp: boolean;
  openInterestUsd: number | null;
  oiChange30dPct: number | null;
  fundingRate: number | null;
  nextFundingTime: number | null;
  oiHistory: SeriesPoint[];
  fundingHistory: SeriesPoint[];
  longShortHistory: SeriesPoint[];
  liquidations24hHourly: LiquidationPoint[];
  liquidations7dDaily: LiquidationPoint[];
};

const HISTORY_DAYS = 30;
const FIRST_RUN_DAYS = 30;
const DAILY_UPDATE_DAYS = 3;
const dayStart = (ms: number): number => Math.floor(ms / DAY_MS) * DAY_MS;
const parseDay = (day: string): number => Date.parse(`${day}T00:00:00.000Z`);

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
  private nextFunding = new Map<string, number>();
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
      await this.prisma.$transaction([this.prisma.liquidationBucket.deleteMany(), this.prisma.derivativesDaily.deleteMany()]);
    });
    this.resets.register(async () => {
      this.clearMemory();
      await this.refreshFunding();
      await this.refreshTickers();
      await this.refreshDaily(); // mock: 30 days of deterministic history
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
    this.nextFunding = new Map();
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

  /** Time of the next funding settlement (epoch ms) of a perp, null when unknown. */
  nextFundingTime(symbol: string): number | null {
    return this.nextFunding.get(symbol) ?? null;
  }

  /** True when the symbol has a USDⓈ-M perpetual of the same name (from the last premium-index load). */
  hasPerp(symbol: string): boolean {
    return this.funding.has(symbol);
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
    this.nextFunding = new Map(items.flatMap((i) => (i.nextFundingTime === null ? [] : [[i.symbol, i.nextFundingTime] as [string, number]])));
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

  // ---------------------------------------------------------------- daily history (Phase 7c)

  /** Age of the newest daily row (Infinity when the table is empty): the daily job is stale when no row of yesterday exists. */
  async dailyAgeMs(): Promise<number> {
    const last = await this.prisma.derivativesDaily.findFirst({ orderBy: { day: 'desc' }, select: { day: true } });
    return last === null ? Infinity : Date.now() - last.day.getTime();
  }

  /**
   * Top 100 perps: open interest (USD), funding (daily mean) and long/short ratio per UTC day → `derivatives_daily`.
   * First run per symbol 30 days back, afterwards the last 3 days. A failing symbol keeps its old rows.
   */
  refreshDaily(): Promise<void> {
    return this.guarded('derivatives-daily', async () => {
      const tickers = (await this.provider.getFuturesTickers()).filter((t) => isPerpUsdt(t.symbol)).sort((a, b) => b.quoteVolume - a.quoteVolume).slice(0, TRACKED_CONTRACTS);
      if (tickers.length === 0) throw new Error('INVALID_RESPONSE');
      const known = new Set((await this.prisma.derivativesDaily.groupBy({ by: ['symbol'] })).map((r) => r.symbol));
      const queue = tickers.map((t) => t.symbol);
      let stored = 0;
      let lastError: unknown = null;
      const worker = async () => {
        for (let sym = queue.shift(); sym !== undefined; sym = queue.shift()) {
          try {
            const days = known.has(sym) ? DAILY_UPDATE_DAYS : FIRST_RUN_DAYS;
            const [oi, funding, ratio] = [await this.provider.getOpenInterestHistory(sym, days), await this.provider.getFundingHistory(sym, days), await this.provider.getLongShortHistory(sym, days).catch(() => [])];
            const byDay = new Map<string, { oi: number | null; funding: number | null; ratio: number | null }>();
            const slot = (day: string) => byDay.get(day) ?? byDay.set(day, { oi: null, funding: null, ratio: null }).get(day)!;
            for (const p of oi) slot(p.day).oi = p.value;
            for (const p of funding) slot(p.day).funding = p.value;
            for (const p of ratio) slot(p.day).ratio = p.value;
            await this.prisma.$transaction(
              [...byDay.entries()].map(([day, v]) =>
                this.prisma.derivativesDaily.upsert({
                  where: { symbol_day: { symbol: sym, day: new Date(parseDay(day)) } },
                  create: { symbol: sym, day: new Date(parseDay(day)), openInterestUsd: v.oi, fundingRateAvg: v.funding, longShortRatio: v.ratio },
                  update: { openInterestUsd: v.oi, fundingRateAvg: v.funding, longShortRatio: v.ratio },
                }),
              ),
            );
            stored++;
          } catch (e) {
            lastError = e;
          }
          if (this.provider.name !== 'mock') await sleep(OI_SPACING_MS);
        }
      };
      await Promise.all(Array.from({ length: OI_CONCURRENCY }, worker));
      if (stored === 0) throw lastError ?? new Error('INVALID_RESPONSE');
    });
  }

  /** `GET /symbols/:symbol/derivatives` (API.md): reads memory and the DB only. */
  async forSymbol(symbol: string): Promise<SymbolDerivatives> {
    const since = dayStart(Date.now()) - (HISTORY_DAYS - 1) * DAY_MS;
    const rows = await this.prisma.derivativesDaily.findMany({ where: { symbol, day: { gte: new Date(since) } }, orderBy: { day: 'asc' } });
    const hasPerp = this.funding.has(symbol);
    if (!hasPerp && this.empty && rows.length === 0) throw new AppError('SOURCE_UNAVAILABLE'); // never loaded: not "no futures market"
    if (!hasPerp) {
      return { hasPerp: false, openInterestUsd: null, oiChange30dPct: null, fundingRate: null, nextFundingTime: null, oiHistory: [], fundingHistory: [], longShortHistory: [], liquidations24hHourly: [], liquidations7dDaily: [] };
    }
    const series = (pick: (r: (typeof rows)[number]) => number | null): SeriesPoint[] =>
      rows.flatMap((r) => {
        const v = pick(r);
        return v === null ? [] : [{ t: r.day.getTime(), value: v }];
      });
    const oiHistory = series((r) => (r.openInterestUsd === null ? null : Number(r.openInterestUsd)));
    const first = oiHistory[0]?.value;
    const current = this.oiUsd.get(symbol) ?? oiHistory[oiHistory.length - 1]?.value ?? null;
    const buckets = await this.liquidationBuckets(symbol);
    const hourStart = Math.floor(Date.now() / HOUR_MS) * HOUR_MS;
    const hourly: LiquidationPoint[] = Array.from({ length: 24 }, (_, i) => {
      const t = hourStart - (23 - i) * HOUR_MS;
      const b = buckets.get(t);
      return { t, longUsd: b?.longUsd ?? 0, shortUsd: b?.shortUsd ?? 0 };
    });
    const today = dayStart(Date.now());
    const daily: LiquidationPoint[] = Array.from({ length: 7 }, (_, i) => ({ t: today - (6 - i) * DAY_MS, longUsd: 0, shortUsd: 0 }));
    for (const [t, b] of buckets) {
      const d = daily.find((x) => x.t === dayStart(t));
      if (d) {
        d.longUsd += b.longUsd;
        d.shortUsd += b.shortUsd;
      }
    }
    return {
      hasPerp: true,
      openInterestUsd: current,
      oiChange30dPct: first && oiHistory.length >= 2 && current !== null ? ((current - first) / first) * 100 : null,
      fundingRate: this.funding.get(symbol) ?? null,
      nextFundingTime: this.nextFunding.get(symbol) ?? null,
      oiHistory,
      fundingHistory: series((r) => r.fundingRateAvg),
      longShortHistory: series((r) => r.longShortRatio),
      liquidations24hHourly: hourly,
      liquidations7dDaily: daily,
    };
  }

  /** Hourly buckets of one symbol of the last 7 UTC days (pending in-memory sums are flushed first), keyed by hour start. */
  private async liquidationBuckets(symbol: string): Promise<Map<number, { longUsd: number; shortUsd: number }>> {
    await this.flush();
    const from = new Date(dayStart(Date.now()) - 6 * DAY_MS);
    const rows = await this.prisma.liquidationBucket.findMany({ where: { symbol, hourStart: { gte: from } } });
    return new Map(rows.map((r) => [r.hourStart.getTime(), { longUsd: Number(r.longUsd), shortUsd: Number(r.shortUsd) }]));
  }
}
