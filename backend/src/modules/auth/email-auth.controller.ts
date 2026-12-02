import { Body, Controller, HttpCode, Post, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ForgotPasswordDto, ResetPasswordDto, VerifyEmailDto } from './dto/auth.dto';
import { EmailAccountService } from './email-account.service';
import { EmailRateLimitGuard } from './email-rate-limit.guard';

/** Account email endpoints, API.md §3.1 / §3.1.2. Every success body is `null`: no token, hash or password hash. */
@Controller('auth')
export class EmailAuthController {
  constructor(private readonly account: EmailAccountService) {}

  @Post('forgot-password')
  @HttpCode(200)
  @UseGuards(EmailRateLimitGuard)
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.account.forgotPassword(dto.email);
  }

  @Post('reset-password')
  @HttpCode(200)
  @UseGuards(EmailRateLimitGuard)
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.account.resetPassword(dto);
  }

  @Post('verify-email')
  @HttpCode(200)
  @UseGuards(EmailRateLimitGuard)
  verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.account.verifyEmail(dto);
  }

  @Post('resend-verification')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  resendVerification(@CurrentUser() u: AuthUser, @Res({ passthrough: true }) res: Response) {
    return this.account.resendVerification(u.id, (s) => res.setHeader('Retry-After', String(s)));
  }
}
