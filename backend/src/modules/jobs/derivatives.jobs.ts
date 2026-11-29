import { Injectable } from '@nestjs/common';
import { DerivativesService } from '../derivatives/derivatives.service';
import type { Job } from './job';
import { JobsService } from './jobs.service';

const MIN_MS = 60_000;

/** Funding rates (`/fapi/v1/premiumIndex`) every 5 min. */
@Injectable()
export class DerivativesFundingJob implements Job {
  readonly name = 'derivatives-funding';
  readonly intervalMs = 5 * MIN_MS;
  readonly source = 'derivatives' as const;
  constructor(
    private readonly derivatives: DerivativesService,
    jobs: JobsService,
  ) {
    jobs.register(this);
  }
  async isStale() {
    return this.derivatives.fundingAgeMs() > this.intervalMs;
  }
  run() {
    return this.derivatives.refreshFunding();
  }
}

/** 24h futures tickers + open interest of the top 100 perps + BTC/ETH long/short ratio every 15 min. */
@Injectable()
export class DerivativesTickersJob implements Job {
  readonly name = 'derivatives-tickers';
  readonly intervalMs = 15 * MIN_MS;
  readonly source = 'derivatives' as const;
  constructor(
    private readonly derivatives: DerivativesService,
    jobs: JobsService,
  ) {
    jobs.register(this);
  }
  async isStale() {
    return this.derivatives.tickersAgeMs() > this.intervalMs;
  }
  run() {
    return this.derivatives.refreshTickers();
  }
}

/** Daily: delete liquidation buckets older than 35 days (DB only, no external source). */
@Injectable()
export class LiquidationsCleanupJob implements Job {
  readonly name = 'liquidations-cleanup';
  readonly intervalMs = 24 * 60 * MIN_MS;
  readonly source = null;
  constructor(
    private readonly derivatives: DerivativesService,
    jobs: JobsService,
  ) {
    jobs.register(this);
  }
  async isStale() {
    return false; // cheap and idempotent: the daily interval is enough
  }
  run() {
    return this.derivatives.cleanup();
  }
}
