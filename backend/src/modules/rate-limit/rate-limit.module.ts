import { Injectable, Module } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';

type Entry = { hits: number; expiresAt: number };

/** Fixed-window in-memory storage with a reset hook for POST /test/reset. */
@Injectable()
export class ResettableThrottlerStorage implements ThrottlerStorage {
  private readonly entries = new Map<string, Entry>();

  async increment(key: string, ttl: number, limit: number) {
    const now = Date.now();
    let e = this.entries.get(key);
    if (!e || e.expiresAt <= now) {
      e = { hits: 0, expiresAt: now + ttl };
      this.entries.set(key, e);
    }
    e.hits += 1;
    const timeToExpire = Math.ceil((e.expiresAt - now) / 1000);
    const isBlocked = e.hits > limit;
    return { totalHits: e.hits, timeToExpire, isBlocked, timeToBlockExpire: isBlocked ? timeToExpire : 0 };
  }

  /** Clears every counter, or only the keys starting with `prefix` (e.g. `email:`). */
  reset(prefix?: string): void {
    if (prefix === undefined) return this.entries.clear();
    for (const k of this.entries.keys()) if (k.startsWith(prefix)) this.entries.delete(k);
  }
}

@Module({ providers: [ResettableThrottlerStorage], exports: [ResettableThrottlerStorage] })
export class RateLimitModule {}
