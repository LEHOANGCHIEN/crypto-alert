import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AppError } from '../../common/app-error';
import { PrismaService } from '../../prisma/prisma.service';
import { SymbolRegistry } from '../market/symbol-registry';
import { TickerStore } from '../market/ticker-store';
import { isConditionMet, type AlertCondition, type AlertStatus } from './alert-match';
import { AlertWorker } from './alert-worker.service';

export const ACTIVE_ALERT_LIMIT = 20;

export type AlertInput = { symbol: string; condition: AlertCondition; targetPrice: number };
/** The client or an interactive transaction. */
type Db = Pick<PrismaService, 'alert'> | Prisma.TransactionClient;

/** Fields of the API.md §2 `Alert` type (Decimal/Date serialised globally). */
export const alertSelect = {
  id: true,
  symbol: true,
  condition: true,
  targetPrice: true,
  status: true,
  triggeredPrice: true,
  createdAt: true,
  triggeredAt: true,
} as const;

@Injectable()
export class AlertsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly symbols: SymbolRegistry,
    private readonly tickers: TickerStore,
    private readonly worker: AlertWorker,
  ) {}

  list(userId: number, status?: AlertStatus) {
    return this.prisma.alert.findMany({
      where: { userId, ...(status ? { status } : {}) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: alertSelect,
    });
  }

  /**
   * The checks of `POST /alerts` after validation, in their order (API.md §3.5): symbol exists → active limit → current price →
   * already met. Writes nothing; the assistant's `draft_alert` runs exactly these (reviews/phase-7f-assistant.decision.md §5).
   */
  async check(db: Db, userId: number, input: AlertInput): Promise<{ currentPrice: number; activeAlerts: number }> {
    await this.symbols.require(input.symbol);
    const activeAlerts = await db.alert.count({ where: { userId, status: 'ACTIVE' } });
    if (activeAlerts >= ACTIVE_ALERT_LIMIT) throw new AppError('ALERT_LIMIT_REACHED');
    const ticker = await this.tickers.get(input.symbol);
    if (!ticker) throw new AppError('MARKET_DATA_UNAVAILABLE');
    if (isConditionMet(input.condition, input.targetPrice, ticker.lastPrice)) throw new AppError('ALERT_CONDITION_ALREADY_MET');
    return { currentPrice: ticker.lastPrice, activeAlerts };
  }

  /** The checks, then the row; `db` is the client or a transaction (the assistant's confirm-alert). Call `index` after the commit. */
  async insert(db: Db, userId: number, input: AlertInput) {
    await this.check(db, userId, input);
    return db.alert.create({
      data: { userId, symbol: input.symbol, condition: input.condition, targetPrice: input.targetPrice },
      select: alertSelect,
    });
  }

  /** The AlertWorker starts watching a new alert. */
  index(userId: number, alert: { id: number; symbol: string; condition: AlertCondition; targetPrice: Prisma.Decimal }): void {
    this.worker.add({ id: alert.id, userId, symbol: alert.symbol, condition: alert.condition, targetPrice: alert.targetPrice.toNumber() });
  }

  /** `POST /alerts`: validation (DTO) → `insert` → `index`. */
  async create(userId: number, input: AlertInput) {
    const alert = await this.insert(this.prisma, userId, input);
    this.index(userId, alert);
    return alert;
  }

  /** ACTIVE or TRIGGERED; another user's alert is reported exactly like a missing one. */
  async remove(userId: number, id: number) {
    const { count } = await this.prisma.alert.deleteMany({ where: { id, userId } });
    if (count === 0) throw new AppError('ALERT_NOT_FOUND');
    this.worker.remove(id);
    return { id };
  }
}
