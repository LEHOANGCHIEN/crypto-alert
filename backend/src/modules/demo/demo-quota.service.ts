import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/app-error';
import { isDemoUser } from '../../common/demo/is-demo-user';
import { PrismaService } from '../../prisma/prisma.service';
import { PrismaCallCounterStore } from '../sources/call-counter.store';

/** Uses per UTC day, shared by everybody who uses the demo account. `source` is the row of `source_call_counters`. */
export const DEMO_LIMITS = {
  assistant: { source: 'demo-assistant', perDay: 5 },
  screener: { source: 'demo-screener', perDay: 5 },
} as const;
export type DemoLimit = keyof typeof DEMO_LIMITS;

const DAY = 86_400_000;
const utcDay = (now: Date): string => now.toISOString().slice(0, 10);

/** The demo account's daily limits. Counted apart from what it stores, so deleting a conversation gives nothing back. */
@Injectable()
export class DemoQuotaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly counters: PrismaCallCounterStore,
  ) {}

  /** Uses left today, or null for a normal account. */
  async remaining(userId: number, limit: DemoLimit, now: Date): Promise<number | null> {
    if (!(await isDemoUser(this.prisma, userId))) return null;
    const { source, perDay } = DEMO_LIMITS[limit];
    return Math.max(0, perDay - (await this.counters.get(source, utcDay(now))));
  }

  /** Takes one use (`RATE_LIMITED` when none is left) and returns how to give it back. Nothing happens for a normal account. */
  async reserve(userId: number, limit: DemoLimit, now: Date): Promise<() => Promise<void>> {
    if (!(await isDemoUser(this.prisma, userId))) return async () => undefined;
    const { source, perDay } = DEMO_LIMITS[limit];
    const day = utcDay(now);
    if (!(await this.counters.tryIncrement(source, day, perDay))) {
      throw new AppError('RATE_LIMITED', undefined, Math.ceil((Date.parse(`${day}T00:00:00Z`) + DAY - now.getTime()) / 1000));
    }
    return () => this.counters.release(source, day);
  }
}
