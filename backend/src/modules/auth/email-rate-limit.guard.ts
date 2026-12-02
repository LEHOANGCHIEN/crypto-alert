import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ExecutionContext } from '@nestjs/common';
import type { ThrottlerRequest } from '@nestjs/throttler';
import type { Env } from '../../config/env';
import { AuthRateLimitGuard } from './auth-rate-limit.guard';

/**
 * Own bucket `email` per client IP for forgot-password, reset-password and verify-email (API.md §3.1.2): its own key prefix
 * and its own limit (`EMAIL_RATE_LIMIT_PER_MINUTE`), so it never shares counts with the login bucket.
 */
@Injectable()
export class EmailRateLimitGuard extends AuthRateLimitGuard {
  @Inject(ConfigService) private readonly config!: ConfigService<Env, true>;

  protected generateKey(_context: ExecutionContext, tracker: string, name: string): string {
    return `email:${name}:${tracker}`;
  }

  protected async handleRequest(props: ThrottlerRequest): Promise<boolean> {
    return super.handleRequest({ ...props, limit: this.config.get('EMAIL_RATE_LIMIT_PER_MINUTE', { infer: true }) });
  }
}
