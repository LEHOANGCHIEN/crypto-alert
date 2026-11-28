import { Controller, Get } from '@nestjs/common';
import { DerivativesService } from './derivatives.service';

/** API.md §3.11 (public; reads memory and the liquidation buckets only). */
@Controller('derivatives')
export class DerivativesController {
  constructor(private readonly derivatives: DerivativesService) {}

  @Get('summary')
  summary() {
    return this.derivatives.summary();
  }
}
