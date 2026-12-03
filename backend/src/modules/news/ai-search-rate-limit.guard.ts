import { Injectable, type ExecutionContext } from '@nestjs/common';
import type { ThrottlerRequest } from '@nestjs/throttler';
import type { Request } from 'express';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { AuthRateLimitGuard } from '../auth/auth-rate-limit.guard';

export const AI_SEARCHES_PER_MINUTE = 20;

/** Own bucket `ai-search` per logged-in user (API.md §3.14). Guests and requests without `q` never reach the LLM and are not counted. Runs after `OptionalJwtAuthGuard`. */
@Injectable()
export class AiSearchRateLimitGuard extends AuthRateLimitGuard {
  protected async shouldSkip(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    return req.user === undefined || req.query.q === undefined;
  }

  protected async getTracker(req: { user: AuthUser }): Promise<string> {
    return String(req.user.id);
  }

  protected generateKey(_context: ExecutionContext, tracker: string, name: string): string {
    return `ai-search:${name}:${tracker}`;
  }

  protected async handleRequest(props: ThrottlerRequest): Promise<boolean> {
    return super.handleRequest({ ...props, limit: AI_SEARCHES_PER_MINUTE, ttl: 60_000 });
  }
}
