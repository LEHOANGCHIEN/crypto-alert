import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { AuthModule } from '../auth/auth.module';
import { CatalogModule } from '../catalog/catalog.module';
import { DemoQuotaModule } from '../demo/demo-quota.module';
import { DerivativesModule } from '../derivatives/derivatives.module';
import { IndicatorService } from './indicator.service';
import { ScreenerParseService } from './screener-parse.service';
import { ScreenerController } from './screener.controller';
import { ScreenerService } from './screener.service';

@Module({
  imports: [AiModule, AuthModule, CatalogModule, DemoQuotaModule, DerivativesModule],
  controllers: [ScreenerController],
  providers: [IndicatorService, ScreenerService, ScreenerParseService],
  exports: [IndicatorService, ScreenerService, ScreenerParseService],
})
export class ScreenerModule {}
