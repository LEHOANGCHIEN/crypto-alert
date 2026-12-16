import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ScreenerParseDto } from './dto/screener-parse.dto';
import { ScreenerParseService } from './screener-parse.service';
import { ScreenerService } from './screener.service';
import { DemoAllowed } from '../../common/demo/demo-allowed.decorator';

/** API.md §3.12: the table is public; describing a filter in words is for logged-in users (an explicit action, decision §6). */
@Controller('screener')
export class ScreenerController {
  constructor(
    private readonly screener: ScreenerService,
    private readonly parser: ScreenerParseService,
  ) {}

  @Get()
  get() {
    return this.screener.get();
  }

  @Post('parse')
  @DemoAllowed()
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  parse(@CurrentUser() u: AuthUser, @Body() body: ScreenerParseDto) {
    return this.parser.parse(u.id, body.text);
  }
}
