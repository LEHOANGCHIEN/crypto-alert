import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

/** Persistence of the per-source, per-UTC-day call counter (`source_call_counters`). */
export interface CallCounterStore {
  /** Atomically counts `amount` calls (default 1) if they all still fit into the day's `budget`; false = nothing was counted. */
  tryIncrement(source: string, day: string, budget: number, amount?: number): Promise<boolean>;
  get(source: string, day: string): Promise<number>;
  clear(): Promise<void>;
}

@Injectable()
export class PrismaCallCounterStore implements CallCounterStore {
  constructor(private readonly prisma: PrismaService) {}

  async tryIncrement(source: string, day: string, budget: number, amount = 1): Promise<boolean> {
    if (budget < amount) return false;
    const rows = await this.prisma.$queryRaw<{ calls: number }[]>(Prisma.sql`
      INSERT INTO source_call_counters (source, day, calls) VALUES (${source}, ${day}::date, ${amount})
      ON CONFLICT (source, day) DO UPDATE SET calls = source_call_counters.calls + ${amount}
      WHERE source_call_counters.calls + ${amount} <= ${budget}
      RETURNING calls`);
    return rows.length === 1;
  }

  /** Gives back one counted call of something that did not happen in the end. */
  async release(source: string, day: string): Promise<void> {
    await this.prisma.sourceCallCounter.updateMany({ where: { source, day: new Date(`${day}T00:00:00Z`), calls: { gt: 0 } }, data: { calls: { decrement: 1 } } });
  }

  async get(source: string, day: string): Promise<number> {
    const row = await this.prisma.sourceCallCounter.findUnique({ where: { source_day: { source, day: new Date(`${day}T00:00:00Z`) } } });
    return row?.calls ?? 0;
  }

  async clear(): Promise<void> {
    await this.prisma.sourceCallCounter.deleteMany();
  }
}
