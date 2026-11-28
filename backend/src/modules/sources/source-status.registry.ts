import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import { errorCode, SOURCE_NAMES, type SourceName, type SourceStatus } from './source.types';

/** Per-source status shown in `/health` → `sources` and on `/status` (ARCHITECTURE §1). */
@Injectable()
export class SourceStatusRegistry {
  private readonly states = new Map<SourceName, SourceStatus>();
  private readonly cacheClearers = new Map<SourceName, () => Promise<void>>();

  constructor(config: ConfigService<Env, true>) {
    const providers: Record<SourceName, string> = {
      catalog: config.get('CATALOG_PROVIDER', { infer: true }),
      derivatives: config.get('DERIVATIVES_PROVIDER', { infer: true }),
      sentiment: config.get('SENTIMENT_PROVIDER', { infer: true }),
    };
    for (const name of SOURCE_NAMES) this.states.set(name, this.initial(name, providers[name]));
    if (providers.catalog === 'coingecko' && !config.get('COINGECKO_API_KEY', { infer: true })) this.unconfigured('catalog');
  }

  private initial(name: SourceName, provider: string): SourceStatus {
    // A mock never fails on its own; a real source has nothing until its first successful job.
    return { provider, status: provider === 'mock' ? 'ok' : 'unavailable', lastSuccessAt: null, lastErrorCode: null };
  }

  get(name: SourceName): SourceStatus {
    return { ...this.states.get(name)! };
  }

  /** Last status change of a source whose job succeeded. */
  success(name: SourceName, at: Date = new Date()): void {
    this.set(name, { status: 'ok', lastSuccessAt: at.toISOString(), lastErrorCode: null });
  }

  /** A call failed: `stale` while a cache exists (it is still served), else `unavailable`. */
  failure(name: SourceName, error: unknown, hasCache: boolean): void {
    this.set(name, { status: hasCache ? 'stale' : 'unavailable', lastErrorCode: errorCode(error) });
  }

  unconfigured(name: SourceName): void {
    this.set(name, { status: 'unconfigured', lastErrorCode: null });
  }

  budgetExhausted(name: SourceName): void {
    this.set(name, { status: 'budget_exhausted', lastErrorCode: null });
  }

  /** Back to the state right after boot (POST /test/reset). */
  reset(name: SourceName): void {
    const cur = this.states.get(name)!;
    this.states.set(name, { ...this.initial(name, cur.provider) });
  }

  /** A source module tells how its cache is emptied (POST /test/sources/state { clearCache }). */
  registerCacheClearer(name: SourceName, clear: () => Promise<void>): void {
    this.cacheClearers.set(name, clear);
  }

  async clearCache(name: SourceName): Promise<void> {
    await this.cacheClearers.get(name)?.();
  }

  private set(name: SourceName, patch: Partial<SourceStatus>): void {
    this.states.set(name, { ...this.states.get(name)!, ...patch });
  }
}
