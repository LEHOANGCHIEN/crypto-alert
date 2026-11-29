import { Injectable } from '@nestjs/common';
import { IndicatorService } from '../screener/indicator.service';
import type { Job } from './job';
import { JobsService } from './jobs.service';

const HOUR_MS = 3_600_000;

/** Technical indicators of every USDT pair from 1d klines (Binance spot), every 60 min (docs/DATA-SOURCES.md §4). */
@Injectable()
export class ScreenerIndicatorsJob implements Job {
  readonly name = 'screener-indicators';
  readonly intervalMs = HOUR_MS;
  readonly source = null;
  constructor(
    private readonly indicators: IndicatorService,
    jobs: JobsService,
  ) {
    jobs.register(this);
  }
  async isStale() {
    return (await this.indicators.ageMs()) > this.intervalMs;
  }
  run() {
    return this.indicators.refresh();
  }
}
