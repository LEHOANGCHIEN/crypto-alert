import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { DerivativesModule } from '../derivatives/derivatives.module';
import { SymbolsController } from './symbols.controller';
import { SymbolsService } from './symbols.service';

/** Phase 7c symbol page API. Reads other modules only through their exported services (MarketModule is global). */
@Module({
  imports: [CatalogModule, DerivativesModule],
  controllers: [SymbolsController],
  providers: [SymbolsService],
  exports: [SymbolsService], // Phase 7f: the assistant's tools read technicals and derivatives through it
})
export class SymbolsModule {}
