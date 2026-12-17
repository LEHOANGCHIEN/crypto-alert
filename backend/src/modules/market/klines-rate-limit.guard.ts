import { Injectable } from '@nestjs/common';
import type { ThrottlerRequest } from '@nestjs/throttler';
import { AuthRateLimitGuard } from '../auth/auth-rate-limit.guard';

export const KLINES_PER_MINUTE = 120;

/** Own bucket `klines` per client IP: a candle request can make the server call Binance (API.md §3.3). */
@Injectable()
export class KlinesRateLimitGuard extends AuthRateLimitGuard {
  protected generateKey(...[, tracker, name]: Parameters<AuthRateLimitGuard['generateKey']>): string {
    return `klines:${name}:${tracker}`;
  }

  protected async handleRequest(props: ThrottlerRequest): Promise<boolean> {
    return super.handleRequest({ ...props, limit: KLINES_PER_MINUTE, ttl: 60_000 });
  }
}
