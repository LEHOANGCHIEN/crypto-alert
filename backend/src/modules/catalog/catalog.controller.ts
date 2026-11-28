import { Controller, Get, Query } from '@nestjs/common';
import { CatalogService } from './catalog.service';
import { CoinsQueryDto, HistoryQueryDto } from './dto/catalog-query.dto';

/** API.md §3.9 (public; reads the cache only). */
@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('global')
  global() {
    return this.catalog.getGlobal();
  }

  @Get('global/history')
  history(@Query() q: HistoryQueryDto) {
    return this.catalog.getHistory(q.range);
  }

  @Get('coins')
  coins(@Query() q: CoinsQueryDto) {
    return this.catalog.getCoins(q.limit ?? 100);
  }

  @Get('trending')
  trending() {
    return this.catalog.getTrending();
  }
}
