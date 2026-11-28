import { Controller, Get, Query } from '@nestjs/common';
import { FearGreedQueryDto } from './dto/fear-greed-query.dto';
import { SentimentService } from './sentiment.service';

/** API.md §3.10 (public). */
@Controller('sentiment')
export class SentimentController {
  constructor(private readonly sentiment: SentimentService) {}

  @Get('fear-greed')
  fearGreed(@Query() q: FearGreedQueryDto) {
    return this.sentiment.get(q.days ?? 30);
  }
}
