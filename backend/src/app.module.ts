import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv, testEndpointsEnabled } from './config/env';
import { PrismaModule } from './prisma/prisma.module';
import { MarketModule } from './modules/market/market.module';
import { HealthModule } from './modules/health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { WatchlistModule } from './modules/watchlist/watchlist.module';
import { AlertsModule } from './modules/alerts/alerts.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { SourcesModule } from './modules/sources/sources.module';
import { SentimentModule } from './modules/sentiment/sentiment.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { DerivativesModule } from './modules/derivatives/derivatives.module';
import { ScreenerModule } from './modules/screener/screener.module';
import { SymbolsModule } from './modules/symbols/symbols.module';
import { CommunityModule } from './modules/community/community.module';
import { CommunitySamplesModule } from './modules/community-samples/community-samples.module';
import { JobsModule } from './modules/jobs/jobs.module';
import { TestSupportModule } from './modules/test-support/test-support.module';
import { AssistantModule } from './modules/assistant/assistant.module';
import { DemoModule } from './modules/demo/demo.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv, envFilePath: ['.env', '../.env'] }),
    PrismaModule,
    SourcesModule,
    SentimentModule,
    CatalogModule,
    DerivativesModule,
    ScreenerModule,
    SymbolsModule,
    JobsModule,
    MarketModule,
    HealthModule,
    AuthModule,
    UsersModule,
    CommunityModule, // after UsersModule: /users/me before /users/:username
    CommunitySamplesModule,
    RealtimeModule,
    WatchlistModule,
    AlertsModule,
    NotificationsModule,
    AssistantModule,
    DemoModule,
    // Test routes must not exist at all unless explicitly enabled (route → NOT_FOUND otherwise).
    ...(testEndpointsEnabled(process.env) ? [TestSupportModule] : []),
  ],
})
export class AppModule {}
