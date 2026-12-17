import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import * as argon2 from 'argon2';
import { AppError } from '../../common/app-error';
import type { Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { DEMO_EMAIL, DEMO_PASSWORD, DEMO_USERNAME } from '../../seed/seed-demo';
import { AlertWorker } from '../alerts/alert-worker.service';
import { TickerStore } from '../market/ticker-store';
import { TestResetRegistry } from '../sources/test-reset.registry';
import { freeUsername } from '../users/username';

export const DEMO_DISPLAY_NAME = 'Demo';
export const DEMO_WATCHLIST = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
const HOUR = 3_600_000;
/** The default of Prisma (5 s) is short for a database that has just woken up. */
const RESET_TRANSACTION = { maxWait: 10_000, timeout: 30_000 };
const RETRY_MS = 30_000;
const RETRIES = 20;

/** Rounds to two significant digits, away from the live price: up for an ABOVE target, down for a BELOW one. */
export function readablePrice(value: number, round: (x: number) => number): number {
  const step = 10 ** (Math.floor(Math.log10(value)) - 1);
  return Number((round(value / step) * step).toPrecision(2));
}

/**
 * The public demo account (`DEMO_ACCOUNT=on`, API.md §3.1.3): created or restored after start-up and daily at 00:00 UTC. Only rows
 * of the demo account are touched. With `off` nothing runs. Logs counts and codes only.
 */
@Injectable()
export class DemoService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('Demo');
  private override: boolean | null = null;
  private running: Promise<number> | null = null;
  private retry: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    private readonly tickers: TickerStore,
    private readonly worker: AlertWorker,
    private readonly resets: TestResetRegistry,
  ) {}

  onModuleInit(): void {
    this.resets.register(async () => {
      this.override = null;
    });
  }

  onApplicationShutdown(): void {
    if (this.retry) clearTimeout(this.retry);
  }

  get enabled(): boolean {
    return this.override ?? this.config.get('DEMO_ACCOUNT', { infer: true }) === 'on';
  }

  /** `POST /test/demo/enabled` (test builds only). */
  setEnabled(enabled: boolean): void {
    this.override = enabled;
  }

  /** Called by `main.ts` after `listen`: returns at once, never fails the start; tried again while the market has no price yet. */
  start(attempt = 1): void {
    if (!this.enabled) return;
    void this.reset().catch((e: unknown) => {
      const result = e instanceof AppError ? e.code : e instanceof Error ? e.name : 'UNKNOWN';
      this.log.warn(JSON.stringify({ task: 'demo-reset', attempt, result }));
      if (attempt < RETRIES) this.retry = setTimeout(() => this.start(attempt + 1), RETRY_MS).unref();
    });
  }

  @Cron('0 0 * * *', { name: 'demo-reset', timeZone: 'UTC' })
  daily(): void {
    this.start();
  }

  /** The demo account's id for a login; creates it first when the start-up task has not managed to yet. */
  async userId(): Promise<number> {
    const user = await this.prisma.user.findUnique({ where: { email: DEMO_EMAIL }, select: { id: true, isDemo: true } });
    return user?.isDemo ? user.id : this.reset();
  }

  /** Creates or restores the demo account and its data; callers arriving together share one run. Returns its id. */
  reset(): Promise<number> {
    this.running ??= this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run(): Promise<number> {
    // Read and computed before the transaction: without a price nothing is changed, and the transaction stays short.
    const price = async (symbol: string) => {
      const ticker = await this.tickers.get(symbol);
      if (!ticker) throw new AppError('MARKET_DATA_UNAVAILABLE');
      return ticker.lastPrice;
    };
    const [btc, eth, sol] = [await price('BTCUSDT'), await price('ETHUSDT'), await price('SOLUSDT')];
    const passwordHash = await argon2.hash(DEMO_PASSWORD, { type: argon2.argon2id });
    const now = new Date();

    const userId = await this.prisma.$transaction(async (tx) => {
      const owner = await tx.user.findUnique({ where: { username: DEMO_USERNAME }, select: { email: true } });
      const free = owner === null || owner.email === DEMO_EMAIL; // somebody else may have chosen it
      const data = { passwordHash, displayName: DEMO_DISPLAY_NAME, bio: null, role: 'user' as const, emailVerifiedAt: now, isDemo: true };
      const user = await tx.user.upsert({
        where: { email: DEMO_EMAIL },
        update: { ...data, ...(free && { username: DEMO_USERNAME }) },
        create: { ...data, email: DEMO_EMAIL, username: free ? DEMO_USERNAME : await freeUsername(tx, DEMO_USERNAME) },
        select: { id: true },
      });
      const mine = { userId: user.id };
      await tx.assistantConversation.deleteMany({ where: mine });
      await tx.notification.deleteMany({ where: mine });
      await tx.alert.deleteMany({ where: mine });
      await tx.watchlistItem.deleteMany({ where: mine });
      await tx.userSettings.deleteMany({ where: mine });
      await tx.userIdentity.deleteMany({ where: mine });
      await tx.emailToken.deleteMany({ where: mine });

      await tx.userSettings.create({ data: mine });
      await tx.watchlistItem.createMany({ data: DEMO_WATCHLIST.map((symbol, i) => ({ ...mine, symbol, createdAt: new Date(now.getTime() + i) })) });
      await tx.alert.create({ data: { ...mine, symbol: 'BTCUSDT', condition: 'ABOVE', targetPrice: readablePrice(btc * 2, Math.ceil) } });
      await tx.alert.create({ data: { ...mine, symbol: 'ETHUSDT', condition: 'BELOW', targetPrice: readablePrice(eth * 0.5, Math.floor) } });
      const target = readablePrice(sol * 0.95, Math.floor);
      const triggeredAt = new Date(now.getTime() - HOUR);
      const triggered = await tx.alert.create({ data: { ...mine, symbol: 'SOLUSDT', condition: 'ABOVE', targetPrice: target, status: 'TRIGGERED', triggeredPrice: sol, triggeredAt, createdAt: new Date(now.getTime() - 2 * HOUR) }, select: { id: true } });
      await tx.notification.create({
        data: { ...mine, alertId: triggered.id, type: 'ALERT_TRIGGERED', payload: { alertId: triggered.id, symbol: 'SOLUSDT', condition: 'ABOVE', targetPrice: target, triggeredPrice: sol }, createdAt: triggeredAt },
      });
      return user.id;
    }, RESET_TRANSACTION);

    await this.worker.reload(); // the worker holds the active alerts in memory
    this.log.log(JSON.stringify({ task: 'demo-reset', watchlist: DEMO_WATCHLIST.length, alerts: 3, notifications: 1 }));
    return userId;
  }
}
