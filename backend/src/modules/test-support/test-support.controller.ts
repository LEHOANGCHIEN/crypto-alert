import { Body, Controller, Get, Inject, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { AppError } from '../../common/app-error';
import { IDENTITY_PROVIDER, type IdentityProvider } from '../auth/identity/identity-provider.interface';
import { MockIdentityProvider } from '../auth/identity/mock.provider';
import { EMAIL_PROVIDER, type EmailProvider } from '../email/email-provider.interface';
import { EmailTokenService } from '../email/email-token.service';
import { EmailService } from '../email/email.service';
import { MockEmailProvider } from '../email/mock.provider';
import { PrismaService } from '../../prisma/prisma.service';
import { AlertWorker } from '../alerts/alert-worker.service';
import { seedDemo } from '../../seed/seed-demo';
import { MARKET_DATA_PROVIDER, type MarketDataProvider } from '../market/providers/market-data-provider.interface';
import { MockProvider } from '../market/providers/mock/mock.provider';
import { SubscriptionManager } from '../market/subscription-manager';
import { SymbolRegistry } from '../market/symbol-registry';
import { TickerStore } from '../market/ticker-store';
import { ResettableThrottlerStorage } from '../rate-limit/rate-limit.module';
import { RealtimeRelay } from '../realtime/realtime.relay';
import { RealtimeService } from '../realtime/realtime.service';
import { DERIVATIVES_PROVIDER, type DerivativesProvider } from '../derivatives/derivatives.types';
import { MockDerivativesProvider } from '../derivatives/providers/mock/mock-derivatives.provider';
import { JobsService } from '../jobs/jobs.service';
import { CallBudgetService } from '../sources/call-budget.service';
import { MockSourceControl } from '../sources/mock-source-control';
import { SourceStatusRegistry } from '../sources/source-status.registry';
import { SOURCE_NAMES } from '../sources/source.types';
import { TestResetRegistry } from '../sources/test-reset.registry';
import { CloseCandleDto, DisconnectDto, LiquidationDto, RunJobDto, SourceStateDto, TickDto } from './dto/market-control.dto';
import { ProfileDescriptionDto } from './dto/catalog-control.dto';
import { EmailEnabledDto, ExpireTokensDto } from './dto/email-control.dto';
import { AuthorizeQueryDto, GoogleEnabledDto, NextIdentityDto } from './dto/oauth-control.dto';

const DEFAULT_DISCONNECT_MS = 3_000;

/** API.md §3.8. Mounted only when ENABLE_TEST_ENDPOINTS=true AND every provider is mock. */
@Controller('test')
export class TestSupportController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(MARKET_DATA_PROVIDER) private readonly provider: MarketDataProvider,
    private readonly throttler: ResettableThrottlerStorage,
    private readonly registry: SymbolRegistry,
    private readonly tickerStore: TickerStore,
    private readonly subscriptions: SubscriptionManager,
    private readonly realtime: RealtimeService,
    private readonly relay: RealtimeRelay,
    private readonly worker: AlertWorker,
    private readonly sources: SourceStatusRegistry,
    private readonly budget: CallBudgetService,
    private readonly mockControl: MockSourceControl,
    private readonly jobs: JobsService,
    private readonly resets: TestResetRegistry,
    @Inject(DERIVATIVES_PROVIDER) private readonly derivatives: DerivativesProvider,
    @Inject(IDENTITY_PROVIDER) private readonly identity: IdentityProvider,
    @Inject(EMAIL_PROVIDER) private readonly emailProvider: EmailProvider,
    private readonly emailService: EmailService,
    private readonly emailTokens: EmailTokenService,
  ) {}

  private mock(): MockProvider {
    if (!(this.provider instanceof MockProvider)) throw new AppError('NOT_FOUND');
    return this.provider;
  }

  private mockIdentity(): MockIdentityProvider {
    if (!(this.identity instanceof MockIdentityProvider)) throw new AppError('NOT_FOUND');
    return this.identity;
  }

  private mockEmail(): MockEmailProvider {
    if (!(this.emailProvider instanceof MockEmailProvider)) throw new AppError('NOT_FOUND');
    return this.emailProvider;
  }

  @Post('reset')
  async reset() {
    // Live clients first, so no subscription of a previous test survives into the next one.
    this.realtime.disconnectAll();
    this.subscriptions.reset();
    this.relay.reset();
    await this.prisma.$executeRawUnsafe(
      'TRUNCATE users, candles, coin_catalog, coin_profiles, coin_market_cap_daily, derivatives_daily, market_snapshots, fear_greed_daily, liquidation_buckets, indicator_snapshots, source_call_counters, coin_description_translations, news_articles, news_article_coins, ai_query_cache, assistant_conversations, assistant_messages, screener_nl_cache RESTART IDENTITY CASCADE',
    );
    await seedDemo(this.prisma);
    // Phase 7b: source states, call counters, mock failure switches; then every source module reloads its fixtures.
    this.mockControl.reset();
    for (const name of SOURCE_NAMES) this.sources.reset(name);
    await this.budget.reset();
    const mock = this.mock();
    mock.reset();
    await this.tickerStore.refresh();
    mock.resetCounters();
    this.throttler.reset();
    // IDs restart at 1 after the truncate: the worker must forget every alert of the previous test.
    await this.worker.reload();
    this.mockIdentity().reset(); // Phase 7c2: mock Google provider back to on, no queued identity
    await this.resets.run();
    // the source reloads above read klines from the mock: tests must start with empty REST call counters
    mock.resetCounters();
    return { ok: true };
  }

  /** Stands in for Google's authorization page: straight back to the callback with a one-time mock code (API.md §3.8). */
  @Get('oauth/google/authorize')
  authorize(@Query() q: AuthorizeQueryDto, @Res() res: Response): void {
    const code = this.mockIdentity().issueCode();
    res.setHeader('Cache-Control', 'no-store');
    res.redirect(302, `/api/v1/auth/google/callback?${new URLSearchParams({ code, state: q.state }).toString()}`);
  }

  /** What the next mock token exchange returns (one-shot). */
  @Post('oauth/google/next-identity')
  nextIdentity(@Body() body: NextIdentityDto) {
    this.mockIdentity().setNextIdentity({ sub: body.sub, email: body.email, emailVerified: body.emailVerified, name: body.name ?? null });
    return { ok: true };
  }

  @Post('oauth/google/fail-next')
  failNext() {
    this.mockIdentity().failNext();
    return { ok: true };
  }

  /** Switches the mock Google provider on or off (`GET /auth/providers`, `start`). */
  @Post('oauth/google/enabled')
  googleEnabled(@Body() body: GoogleEnabledDto) {
    this.mockIdentity().setEnabled(body.enabled);
    return { ok: true };
  }

  /** What the mock email provider "sent", newest first (API.md §3.8). */
  @Get('email/outbox')
  outbox() {
    return { messages: this.mockEmail().outbox() };
  }

  @Post('email/enabled')
  emailEnabled(@Body() body: EmailEnabledDto) {
    this.mockEmail().setEnabled(body.enabled);
    return { ok: true };
  }

  @Post('email/expire-tokens')
  async expireTokens(@Body() body: ExpireTokensDto) {
    await this.emailTokens.expireAllOf(body.email);
    return { ok: true };
  }

  /** Clears the 60 s send windows and the `email` rate-limit bucket, so a test never has to wait (not tokens, not the outbox). */
  @Post('email/reset-limits')
  resetEmailLimits() {
    this.emailService.clearWindows();
    this.throttler.reset('email:');
    return { ok: true };
  }

  /** While `failing`, the mock provider of that source throws HTTP_503; `clearCache` also empties its cache. */
  @Post('sources/state')
  async sourcesState(@Body() body: SourceStateDto) {
    this.mockControl.setFailing(body.source, body.failing);
    if (body.clearCache) await this.sources.clearCache(body.source);
    return { ok: true };
  }

  /** The English description CoinGecko would deliver next time (AC-AI-02). */
  @Post('catalog/profile-description')
  async profileDescription(@Body() body: ProfileDescriptionDto) {
    const { count } = await this.prisma.coinProfile.updateMany({ where: { coingeckoId: body.coingeckoId }, data: { description: body.description } });
    if (count === 0) throw new AppError('NOT_FOUND');
    return { ok: true };
  }

  /** Runs one job now and waits for it (job names: docs/DATA-SOURCES.md). */
  @Post('jobs/run')
  async runJob(@Body() body: RunJobDto) {
    const job = this.jobs.get(body.job);
    await this.jobs.runNow(job.name);
    if (job.source) return { ok: true, status: this.sources.get(job.source) };
    // Jobs without an external source (indicators, cleanup) report the market-data provider.
    const s = this.provider.getStatus();
    return {
      ok: true,
      status: { provider: s.name, status: s.connected ? 'ok' : 'unavailable', lastSuccessAt: s.lastMessageAt === null ? null : new Date(s.lastMessageAt).toISOString(), lastErrorCode: null },
    };
  }

  @Post('market/tick')
  async tick(@Body() body: TickDto) {
    await this.registry.require(body.symbol);
    return { ticker: this.mock().tick(body.symbol, body.price, body.quoteVolume) };
  }

  /** Pushes one mock futures force order (a SELL order = a long liquidated). */
  @Post('market/liquidation')
  liquidation(@Body() body: LiquidationDto) {
    if (!(this.derivatives instanceof MockDerivativesProvider)) throw new AppError('NOT_FOUND');
    this.derivatives.pushLiquidation({ symbol: body.symbol, side: body.side, usd: body.usd, at: Date.now() });
    return { ok: true };
  }

  @Post('market/close-candle')
  async closeCandle(@Body() body: CloseCandleDto) {
    await this.registry.require(body.symbol);
    return this.mock().closeCandle(body.symbol, body.interval);
  }

  @Post('market/disconnect')
  disconnect(@Body() body: DisconnectDto) {
    this.mock().simulateDisconnect(body.durationMs ?? DEFAULT_DISCONNECT_MS);
    return { ok: true };
  }

  /** Simulates a backend restart for the worker: memory cleared, ACTIVE alerts reloaded from the DB (AC-ALERT-09). */
  @Post('worker/reload')
  async workerReload() {
    return { activeAlerts: await this.worker.reload() };
  }

  @Get('market/stats')
  stats() {
    return this.mock().getStats();
  }
}
