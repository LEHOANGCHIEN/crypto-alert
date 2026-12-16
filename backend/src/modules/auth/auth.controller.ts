import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AppError } from '../../common/app-error';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { EmailService } from '../email/email.service';
import { AuthRateLimitGuard } from './auth-rate-limit.guard';
import { AuthService } from './auth.service';
import { ChangePasswordDto, LoginDto, RegisterDto, SetPasswordDto } from './dto/auth.dto';
import { IDENTITY_PROVIDER, type IdentityProvider } from './identity/identity-provider.interface';
import { REFRESH_COOKIE, RefreshCookieService } from './refresh-cookie.service';
import { DemoAllowed } from '../../common/demo/demo-allowed.decorator';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly cookies: RefreshCookieService,
    @Inject(IDENTITY_PROVIDER) private readonly identity: IdentityProvider,
    private readonly email: EmailService,
  ) {}

  /** API.md §3.1: which sign-in buttons the frontend may show. */
  @Get('providers')
  providers(): { google: boolean; email: boolean } {
    return { google: this.identity.isEnabled(), email: this.email.isEnabled() };
  }

  @Post('register')
  @UseGuards(AuthRateLimitGuard)
  async register(@Body() dto: RegisterDto, @Res({ passthrough: true }) res: Response) {
    const { result, refreshToken } = await this.auth.register(dto);
    this.cookies.set(res, refreshToken);
    return result;
  }

  @Post('login')
  @HttpCode(200)
  @UseGuards(AuthRateLimitGuard)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    const { result, refreshToken } = await this.auth.login(dto);
    this.cookies.set(res, refreshToken);
    return result;
  }

  @Post('refresh')
  @DemoAllowed()
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    try {
      const { result, refreshToken } = await this.auth.refresh(req.cookies?.[REFRESH_COOKIE]);
      this.cookies.set(res, refreshToken);
      return result;
    } catch (e) {
      if (e instanceof AppError && e.code === 'REFRESH_TOKEN_INVALID') this.cookies.clear(res);
      throw e;
    }
  }

  @Post('logout')
  @DemoAllowed()
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<null> {
    await this.auth.logout(req.cookies?.[REFRESH_COOKIE]);
    this.cookies.clear(res);
    return null;
  }

  @Post('change-password')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  changePassword(@CurrentUser() u: AuthUser, @Req() req: Request, @Body() dto: ChangePasswordDto) {
    return this.auth.changePassword(u.id, req.cookies?.[REFRESH_COOKIE], dto);
  }

  @Post('set-password')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  setPassword(@CurrentUser() u: AuthUser, @Req() req: Request, @Body() dto: SetPasswordDto) {
    return this.auth.setPassword(u.id, req.cookies?.[REFRESH_COOKIE], dto);
  }
}
