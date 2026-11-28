import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

/** Persistence of the per-source, per-UTC-day call counter (`source_call_counters`). */
export interface CallCounterStore {
  /** Atomically counts one call unless the day already holds `budget` calls; false = budget reached. */
  tryIncrement(source: string, day: string, budget: number): Promise<boolean>;
  get(source: string, day: string): Promise<number>;
  clear(): Promise<void>;
}

@Injectable()
export class PrismaCallCounterStore implements CallCounterStore {
  constructor(private readonly prisma: PrismaService) {}

  async tryIncrement(source: string, day: string, budget: number): Promise<boolean> {
    if (budget <= 0) return false;
    const rows = await this.prisma.$queryRaw<{ calls: number }[]>(Prisma.sql`
      INSERT INTO source_call_counters (source, day, calls) VALUES (${source}, ${day}::date, 1)
      ON CONFLICT (source, day) DO UPDATE SET calls = source_call_counters.calls + 1
      WHERE source_call_counters.calls < ${budget}
      RETURNING calls`);
    return rows.length === 1;
  }

  async get(source: string, day: string): Promise<number> {
    const row = await this.prisma.sourceCallCounter.findUnique({ where: { source_day: { source, day: new Date(`${day}T00:00:00Z`) } } });
    return row?.calls ?? 0;
  }

  async clear(): Promise<void> {
    await this.prisma.sourceCallCounter.deleteMany();
  }
}
