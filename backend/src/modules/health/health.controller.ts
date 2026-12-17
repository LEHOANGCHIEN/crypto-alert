import { Controller, Get, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_VERSION } from '../../common/app-version';
import type { Env } from '../../config/env';
import { AiService } from '../ai/ai.service';
import { EmailService } from '../email/email.service';
import { NewsContentService, type ContentCounts } from '../news/news-content.service';
import { PrismaService } from '../../prisma/prisma.service';
import { SOURCE_NAMES } from '../sources/source.types';
import { SourceStatusRegistry } from '../sources/source-status.registry';
import { CallBudgetService } from '../sources/call-budget.service';
import { MARKET_DATA_PROVIDER, type MarketDataProvider } from '../market/providers/market-data-provider.interface';

@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(MARKET_DATA_PROVIDER) private readonly provider: MarketDataProvider,
    private readonly sources: SourceStatusRegistry,
    private readonly budget: CallBudgetService,
    private readonly email: EmailService,
    private readonly ai: AiService,
    private readonly newsContent: NewsContentService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Get()
  async get() {
    let db: 'up' | 'down' = 'up';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      db = 'down';
    }
    const s = this.provider.getStatus();
    let callsToday = 0;
    try {
      callsToday = await this.budget.callsToday();
    } catch {
      /* db down: reported through `db` */
    }
    let content: ContentCounts = { pending: 0, ok: 0, unavailable: 0, failed: 0 };
    try {
      content = await this.newsContent.counts();
    } catch {
      /* db down: reported through `db` */
    }
    const [catalog, derivatives, sentiment, news] = SOURCE_NAMES.map((n) => this.sources.get(n));
    return {
      status: db === 'up' && s.connected ? 'ok' : 'degraded',
      db,
      marketData: {
        provider: s.name,
        connected: s.connected,
        lastMessageAt: s.lastMessageAt === null ? null : new Date(s.lastMessageAt),
        activeStreams: s.activeStreams,
      },
      sources: { catalog: { ...catalog, callsToday, dailyBudget: this.budget.dailyBudget }, derivatives, sentiment, news: { ...news, content }, email: await this.email.status(), llm: await this.ai.status() },
      version: APP_VERSION,
      commit: this.config.get('RAILWAY_GIT_COMMIT_SHA', { infer: true })?.slice(0, 7) || null,
      time: new Date(),
    };
  }
}
