import { Controller, Get, HttpCode, Post, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { AppError } from '../../common/app-error';
import { DemoAllowed } from '../../common/demo/demo-allowed.decorator';
import { AuthRateLimitGuard } from '../auth/auth-rate-limit.guard';
import { AuthService } from '../auth/auth.service';
import { RefreshCookieService } from '../auth/refresh-cookie.service';
import { DemoService } from './demo.service';

/** API.md §3.1: signing in as the demo account without typing its password. */
@Controller('auth/demo')
export class DemoController {
  constructor(
    private readonly demo: DemoService,
    private readonly auth: AuthService,
    private readonly cookies: RefreshCookieService,
  ) {}

  @Get()
  status(): { enabled: boolean } {
    return { enabled: this.demo.enabled };
  }

  /** Same per-IP bucket as login and register. */
  @Post()
  @HttpCode(200)
  @UseGuards(AuthRateLimitGuard)
  @DemoAllowed()
  async login(@Res({ passthrough: true }) res: Response) {
    if (!this.demo.enabled) throw new AppError('NOT_FOUND');
    const { result, refreshToken } = await this.auth.startSession(await this.demo.userId());
    this.cookies.set(res, refreshToken);
    return result;
  }
}
