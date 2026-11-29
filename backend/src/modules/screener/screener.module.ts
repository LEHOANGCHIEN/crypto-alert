import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { DerivativesModule } from '../derivatives/derivatives.module';
import { IndicatorService } from './indicator.service';
import { ScreenerController } from './screener.controller';
import { ScreenerService } from './screener.service';

@Module({
  imports: [CatalogModule, DerivativesModule],
  controllers: [ScreenerController],
  providers: [IndicatorService, ScreenerService],
  exports: [IndicatorService, ScreenerService],
})
export class ScreenerModule {}
