import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { AppError } from '../../common/app-error';
import { PrismaService } from '../../prisma/prisma.service';
import { SourceStatusRegistry } from '../sources/source-status.registry';
import { TestResetRegistry } from '../sources/test-reset.registry';
import { classify, SENTIMENT_PROVIDER, type SentimentProvider } from './sentiment.types';

export const FEAR_GREED_DAYS = 60;
const DAY_MS = 86_400_000;

export type FearGreed = {
  current: { value: number; classification: ReturnType<typeof classify>; day: string };
  yesterday: number | null;
  lastWeek: number | null;
  history: { day: string; value: number }[];
};

const dayOf = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (day: string, n: number) => dayOf(new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS));

@Injectable()
export class SentimentService implements OnModuleInit {
  private readonly logger = new Logger('Sentiment');

  constructor(
    private readonly prisma: PrismaService,
    @Inject(SENTIMENT_PROVIDER) private readonly provider: SentimentProvider,
    private readonly registry: SourceStatusRegistry,
    private readonly resets: TestResetRegistry,
  ) {}

  async onModuleInit(): Promise<void> {
    this.registry.registerCacheClearer('sentiment', async () => {
      await this.prisma.fearGreedDaily.deleteMany();
    });
    // POST /test/reset: the mock fixture goes into the table again.
    this.resets.register(() => this.refresh());
    // After a redeploy the cache may already hold today's value: report it instead of "unavailable".
    try {
      if (await this.isCurrent()) this.registry.success('sentiment');
    } catch {
      /* db not ready: the job reports later */
    }
  }

  /** Fetches the last 60 days and upserts them; never throws (the status carries the error). */
  async refresh(): Promise<void> {
    try {
      const entries = await this.provider.getFearGreed(FEAR_GREED_DAYS);
      for (const e of entries) {
        const day = new Date(`${e.day}T00:00:00Z`);
        const data = { value: e.value, classification: classify(e.value) };
        await this.prisma.fearGreedDaily.upsert({ where: { day }, create: { day, ...data }, update: data });
      }
      this.registry.success('sentiment');
    } catch (e) {
      const hasCache = (await this.prisma.fearGreedDaily.count()) > 0;
      this.registry.failure('sentiment', e, hasCache);
      this.logger.warn(`fear & greed refresh failed (${this.registry.get('sentiment').lastErrorCode})`);
    }
  }

  /** True when the newest cached day is today (UTC): the boot catch-up rule has nothing to fetch. */
  async isCurrent(): Promise<boolean> {
    const latest = await this.prisma.fearGreedDaily.findFirst({ orderBy: { day: 'desc' } });
    return latest !== null && dayOf(latest.day) === dayOf(new Date());
  }

  async get(days: number): Promise<FearGreed> {
    const rows = (await this.prisma.fearGreedDaily.findMany({ orderBy: { day: 'desc' }, take: FEAR_GREED_DAYS })).reverse();
    if (rows.length === 0) throw new AppError('SOURCE_UNAVAILABLE');
    const all = rows.map((r) => ({ day: dayOf(r.day), value: r.value }));
    const last = rows[rows.length - 1];
    const at = (day: string) => all.find((r) => r.day === day)?.value ?? null;
    const currentDay = dayOf(last.day);
    return {
      current: { value: last.value, classification: last.classification, day: currentDay },
      yesterday: at(addDays(currentDay, -1)),
      lastWeek: at(addDays(currentDay, -7)),
      history: all.slice(-days),
    };
  }
}
