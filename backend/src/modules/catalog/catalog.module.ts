import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import { CallBudgetService } from '../sources/call-budget.service';
import { MockSourceControl } from '../sources/mock-source-control';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { CoinProfileService } from './coin-profile.service';
import { CATALOG_PROVIDER, type CatalogProvider } from './catalog.types';
import { CoinGeckoProvider } from './providers/coingecko/coingecko.provider';
import { MockCatalogProvider } from './providers/mock/mock-catalog.provider';

@Module({
  controllers: [CatalogController],
  providers: [
    CatalogService,
    CoinProfileService,
    {
      provide: CATALOG_PROVIDER,
      inject: [ConfigService, MockSourceControl, CallBudgetService],
      useFactory: (config: ConfigService<Env, true>, control: MockSourceControl, budget: CallBudgetService): CatalogProvider =>
        config.get('CATALOG_PROVIDER', { infer: true }) === 'mock'
          ? new MockCatalogProvider(control)
          : new CoinGeckoProvider(config.get('COINGECKO_BASE_URL', { infer: true }), config.get('COINGECKO_API_KEY', { infer: true }), budget),
    },
  ],
  exports: [CatalogService, CoinProfileService],
})
export class CatalogModule {}
