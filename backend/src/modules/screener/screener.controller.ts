import { Controller, Get } from '@nestjs/common';
import { ScreenerService } from './screener.service';

/** API.md §3.12 (public). */
@Controller('screener')
export class ScreenerController {
  constructor(private readonly screener: ScreenerService) {}

  @Get()
  get() {
    return this.screener.get();
  }
}
