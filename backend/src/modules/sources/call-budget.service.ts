import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import { PrismaCallCounterStore, type CallCounterStore } from './call-counter.store';
import { SourceStatusRegistry } from './source-status.registry';
import { SourceError } from './source.types';

export const CLOCK = Symbol('CLOCK');
export const BUDGET_SOURCE = 'coingecko';
export const BUDGET_EXHAUSTED = 'BUDGET_EXHAUSTED';

/**
 * Daily CoinGecko budget guard (docs/DATA-SOURCES.md §1): every CoinGecko call passes through `run`. When
 * `COINGECKO_DAILY_CALL_BUDGET` calls were made in the current UTC day, no more calls are made that day and the
 * catalog status becomes `budget_exhausted` (cached data keeps being served).
 */
@Injectable()
export class CallBudgetService implements OnModuleInit {
  private readonly budget: number;

  constructor(
    config: ConfigService<Env, true>,
    @Inject(PrismaCallCounterStore) private readonly store: CallCounterStore,
    private readonly registry: SourceStatusRegistry,
    @Inject(CLOCK) private readonly now: () => Date,
  ) {
    this.budget = config.get('COINGECKO_DAILY_CALL_BUDGET', { infer: true });
  }

  /** After a restart on a day whose budget is already used up, the catalog stays `budget_exhausted`. */
  async onModuleInit(): Promise<void> {
    try {
      if ((await this.callsToday()) >= this.budget) this.registry.budgetExhausted('catalog');
    } catch {
      /* db not ready: consume() flags it later */
    }
  }

  get dailyBudget(): number {
    return this.budget;
  }

  private day(): string {
    return this.now().toISOString().slice(0, 10);
  }

  async callsToday(): Promise<number> {
    return this.store.get(BUDGET_SOURCE, this.day());
  }

  /** Counts one call, or throws `SourceError('BUDGET_EXHAUSTED')` (and flags the catalog) when the day's budget is used up. */
  async consume(): Promise<void> {
    if (!(await this.store.tryIncrement(BUDGET_SOURCE, this.day(), this.budget))) {
      this.registry.budgetExhausted('catalog');
      throw new SourceError(BUDGET_EXHAUSTED);
    }
  }

  /** Runs `call` only if the budget allows one more call. */
  async run<T>(call: () => Promise<T>): Promise<T> {
    await this.consume();
    return call();
  }

  /** POST /test/reset */
  reset(): Promise<void> {
    return this.store.clear();
  }
}
