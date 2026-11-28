import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import { MockSourceControl } from '../sources/mock-source-control';
import { DerivativesController } from './derivatives.controller';
import { DerivativesService } from './derivatives.service';
import { DERIVATIVES_PROVIDER, type DerivativesProvider } from './derivatives.types';
import { BinanceFuturesProvider } from './providers/binance-futures/binance-futures.provider';
import { MockDerivativesProvider } from './providers/mock/mock-derivatives.provider';

@Module({
  controllers: [DerivativesController],
  providers: [
    DerivativesService,
    {
      provide: DERIVATIVES_PROVIDER,
      inject: [ConfigService, MockSourceControl],
      useFactory: (config: ConfigService<Env, true>, control: MockSourceControl): DerivativesProvider =>
        config.get('DERIVATIVES_PROVIDER', { infer: true }) === 'mock'
          ? new MockDerivativesProvider(control)
          : new BinanceFuturesProvider(config.get('BINANCE_FUTURES_REST_BASE_URL', { infer: true }), config.get('BINANCE_FUTURES_WS_BASE_URL', { infer: true })),
    },
  ],
  exports: [DerivativesService, DERIVATIVES_PROVIDER],
})
export class DerivativesModule {}
