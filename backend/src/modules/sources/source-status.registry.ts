import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import { errorCode, SOURCE_NAMES, type SourceName, type SourceStatus } from './source.types';

type Failure = { code: string; hasCache: boolean };
type State = {
  provider: string;
  blocked: 'unconfigured' | 'budget_exhausted' | null;
  /** `unconfigured` from boot (missing key) survives a test reset. */
  bootBlocked: 'unconfigured' | null;
  /** UTC day (YYYY-MM-DD) on which `budget_exhausted` was set; it only ends on a later UTC day. */
  budgetDay: string | null;
  /** Failing jobs of this source by job key; a source is `ok` again when every key has succeeded after its last failure. */
  failures: Map<string, Failure>;
  lastSuccessAt: string | null;
  lastErrorCode: string | null;
};

const DEFAULT_KEY = 'default';
const utcDay = (): string => new Date().toISOString().slice(0, 10);

/** Per-source status shown in `/health` → `sources` and on `/status` (ARCHITECTURE §1). */
@Injectable()
export class SourceStatusRegistry {
  private readonly states = new Map<SourceName, State>();
  private readonly cacheClearers = new Map<SourceName, (() => Promise<void>)[]>();
  private readonly listeners: (() => void)[] = [];

  constructor(config: ConfigService<Env, true>) {
    const providers: Record<SourceName, string> = {
      catalog: config.get('CATALOG_PROVIDER', { infer: true }),
      derivatives: config.get('DERIVATIVES_PROVIDER', { infer: true }),
      sentiment: config.get('SENTIMENT_PROVIDER', { infer: true }),
      news: config.get('NEWS_PROVIDER', { infer: true }),
    };
    for (const name of SOURCE_NAMES) this.states.set(name, this.initial(providers[name]));
    if (providers.catalog === 'coingecko' && !config.get('COINGECKO_API_KEY', { infer: true })) this.unconfigured('catalog');
  }

  private initial(provider: string): State {
    return { provider, blocked: null, bootBlocked: null, budgetDay: null, failures: new Map(), lastSuccessAt: null, lastErrorCode: null };
  }

  get(name: SourceName): SourceStatus {
    const s = this.states.get(name)!;
    const base = { provider: s.provider, lastSuccessAt: s.lastSuccessAt };
    if (s.blocked) return { ...base, status: s.blocked, lastErrorCode: null };
    if (s.failures.size > 0) {
      const all = [...s.failures.values()];
      return { ...base, status: all.every((f) => f.hasCache) ? 'stale' : 'unavailable', lastErrorCode: s.lastErrorCode };
    }
    // A mock never fails on its own; a real source whose job has not finished a run since the start is `starting` (Phase 8 §5).
    return { ...base, status: s.provider === 'mock' || s.lastSuccessAt !== null ? 'ok' : 'starting', lastErrorCode: null };
  }

  /** A job of this source succeeded (`key` = job name; sources with one dataset use the default key). */
  success(name: SourceName, at: Date = new Date(), key: string = DEFAULT_KEY): void {
    const s = this.states.get(name)!;
    s.failures.delete(key);
    // A boot-time block (`unconfigured`) never ends by a success; `budget_exhausted` ends only on a later UTC day.
    if (s.blocked === 'budget_exhausted' && s.budgetDay !== utcDay()) {
      s.blocked = null;
      s.budgetDay = null;
    }
    s.lastSuccessAt = at.toISOString();
    if (s.failures.size === 0) s.lastErrorCode = null;
    this.changed();
  }

  /** A call failed: `stale` while a cache exists (it is still served), else `unavailable`. */
  failure(name: SourceName, error: unknown, hasCache: boolean, key: string = DEFAULT_KEY): void {
    const s = this.states.get(name)!;
    const code = errorCode(error);
    s.failures.set(key, { code, hasCache });
    s.lastErrorCode = code;
    this.changed();
  }

  unconfigured(name: SourceName): void {
    const s = this.states.get(name)!;
    s.blocked = s.bootBlocked = 'unconfigured';
    this.changed();
  }

  budgetExhausted(name: SourceName): void {
    const s = this.states.get(name)!;
    if (s.blocked === 'unconfigured') return;
    s.blocked = 'budget_exhausted';
    s.budgetDay = utcDay();
    this.changed();
  }

  /** Back to the state right after boot (POST /test/reset). */
  reset(name: SourceName): void {
    const cur = this.states.get(name)!;
    this.states.set(name, { ...this.initial(cur.provider), blocked: cur.bootBlocked, bootBlocked: cur.bootBlocked });
  }

  /** A source module tells how its cache is emptied (POST /test/sources/state { clearCache }). */
  registerCacheClearer(name: SourceName, clear: () => Promise<void>): void {
    this.cacheClearers.set(name, [...(this.cacheClearers.get(name) ?? []), clear]);
  }

  async clearCache(name: SourceName): Promise<void> {
    for (const clear of this.cacheClearers.get(name) ?? []) await clear();
    this.changed();
  }

  /** Something derived from a source (a cached screener result) must be rebuilt when its status or cache changes. */
  onChange(listener: () => void): void {
    this.listeners.push(listener);
  }

  private changed(): void {
    for (const l of this.listeners) l();
  }
}
