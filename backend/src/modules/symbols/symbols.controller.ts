import { Controller, Get, Param, Query } from '@nestjs/common';
import { MarketCapRangeQueryDto, SymbolParamDto, TechnicalsQueryDto } from './dto/symbols.dto';
import { SymbolsService } from './symbols.service';

/** API.md §3.13 (public). `:symbol` is validated like the market endpoints; unknown or non-USDT → SYMBOL_NOT_FOUND. */
@Controller('symbols/:symbol')
export class SymbolsController {
  constructor(private readonly symbols: SymbolsService) {}

  @Get('overview')
  overview(@Param() p: SymbolParamDto) {
    return this.symbols.overview(p.symbol);
  }

  @Get('profile')
  profile(@Param() p: SymbolParamDto) {
    return this.symbols.profile(p.symbol);
  }

  @Get('market-cap-history')
  marketCapHistory(@Param() p: SymbolParamDto, @Query() q: MarketCapRangeQueryDto) {
    return this.symbols.marketCapHistory(p.symbol, q.range);
  }

  @Get('technicals')
  technicals(@Param() p: SymbolParamDto, @Query() q: TechnicalsQueryDto) {
    return this.symbols.technicals(p.symbol, q.interval);
  }

  @Get('seasonals')
  seasonals(@Param() p: SymbolParamDto) {
    return this.symbols.seasonals(p.symbol);
  }

  @Get('derivatives')
  derivatives(@Param() p: SymbolParamDto) {
    return this.symbols.derivativesOf(p.symbol);
  }

  @Get('pairs')
  pairs(@Param() p: SymbolParamDto) {
    return this.symbols.pairs(p.symbol);
  }
}
