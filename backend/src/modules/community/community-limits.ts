import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/app-error';
import { ResettableThrottlerStorage } from '../rate-limit/rate-limit.module';

const MINUTE = 60_000;
/** Accepted requests per user (decision 7e §2). Kept in memory like the login limit: a restart of the server clears them. */
const BUCKETS = {
  'community-post:ideas': { limit: 5, ttl: 60 * MINUTE },
  'community-post:minds': { limit: 20, ttl: 60 * MINUTE },
  'community-comment': { limit: 30, ttl: 10 * MINUTE },
  'community-react': { limit: 120, ttl: MINUTE },
  'community-report': { limit: 20, ttl: 24 * 60 * MINUTE },
} as const;

@Injectable()
export class CommunityLimits {
  constructor(private readonly storage: ResettableThrottlerStorage) {}

  /** Call it after every other check, right before writing. Over the limit → RATE_LIMITED with `Retry-After`. */
  async take(bucket: keyof typeof BUCKETS, userId: number): Promise<void> {
    const { limit, ttl } = BUCKETS[bucket];
    const { isBlocked, timeToExpire } = await this.storage.increment(`${bucket}:${userId}`, ttl, limit);
    if (isBlocked) throw new AppError('RATE_LIMITED', undefined, timeToExpire);
  }
}
