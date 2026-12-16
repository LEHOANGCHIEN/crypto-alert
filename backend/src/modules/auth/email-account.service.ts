import { Injectable, Logger } from '@nestjs/common';
import { AppError } from '../../common/app-error';
import { isDemoUser } from '../../common/demo/is-demo-user';
import { PrismaService } from '../../prisma/prisma.service';
import { EmailTokenService } from '../email/email-token.service';
import { EmailService } from '../email/email.service';
import type { EmailLocale } from '../email/templates';
import type { ResetPasswordDto, VerifyEmailDto } from './dto/auth.dto';
import { PasswordService } from './password.service';

/** Forgot / reset password and email verification (decision 7c3 §3, §4). Never logs a token, link or address. */
@Injectable()
export class EmailAccountService {
  private readonly log = new Logger('EmailAccount');

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly tokens: EmailTokenService,
    private readonly mail: EmailService,
  ) {}

  /**
   * Same `200 null` for an existing, a Google-only and an unknown address. Token issuance and the send both run after
   * the response (EmailService.queue), so neither the answer nor its timing depends on Brevo.
   */
  async forgotPassword(email: string): Promise<null> {
    if (!this.mail.isEnabled()) throw new AppError('EMAIL_UNAVAILABLE');
    const user = await this.prisma.user.findUnique({ where: { email }, select: { id: true, displayName: true, isDemo: true, settings: { select: { locale: true } } } });
    if (!user || user.isDemo) return null; // the demo account's password cannot be reset: same answer, no email
    if (this.mail.acquireWindow(`reset:${email}`) > 0) return null; // asked less than 60 s ago: same answer, no second email
    const locale = (user.settings?.locale ?? 'vi') as EmailLocale;
    void (async () => {
      try {
        const token = await this.tokens.issue(user.id, 'RESET_PASSWORD');
        this.mail.queue({ userId: user.id, to: email, displayName: user.displayName, locale, purpose: 'RESET_PASSWORD', token });
      } catch {
        this.log.error(JSON.stringify({ purpose: 'RESET_PASSWORD', userId: user.id, result: 'issue_failed' }));
      }
    })();
    return null;
  }

  /** One transaction: consume the token, set the password, verify the email if needed, revoke every session. Does not log in. */
  async resetPassword(dto: ResetPasswordDto): Promise<null> {
    const passwordHash = await this.passwords.hash(dto.newPassword);
    await this.prisma.$transaction(async (tx) => {
      const userId = await this.tokens.consume(tx, dto.token, 'RESET_PASSWORD');
      if (userId === null) throw new AppError('EMAIL_TOKEN_INVALID');
      if (await isDemoUser(tx, userId)) throw new AppError('DEMO_READ_ONLY'); // the rollback leaves the token as it was
      const now = new Date();
      await tx.user.update({ where: { id: userId }, data: { passwordHash } });
      await tx.user.updateMany({ where: { id: userId, emailVerifiedAt: null }, data: { emailVerifiedAt: now } });
      await tx.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
    });
    return null;
  }

  /** Consume the token and set `emailVerifiedAt` (an existing value is kept). */
  async verifyEmail(dto: VerifyEmailDto): Promise<null> {
    await this.prisma.$transaction(async (tx) => {
      const userId = await this.tokens.consume(tx, dto.token, 'VERIFY_EMAIL');
      if (userId === null) throw new AppError('EMAIL_TOKEN_INVALID');
      await tx.user.updateMany({ where: { id: userId, emailVerifiedAt: null }, data: { emailVerifiedAt: new Date() } });
    });
    return null;
  }

  /** `retryAfter` receives the seconds left when the 60 s window is still running. */
  async resendVerification(userId: number, retryAfter: (seconds: number) => void): Promise<null> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, displayName: true, emailVerifiedAt: true, settings: { select: { locale: true } } } });
    if (!user) throw new AppError('UNAUTHENTICATED');
    if (user.emailVerifiedAt !== null) throw new AppError('EMAIL_ALREADY_VERIFIED');
    if (!this.mail.isEnabled()) throw new AppError('EMAIL_UNAVAILABLE');
    const wait = this.mail.acquireWindow(`resend:${user.id}`);
    if (wait > 0) {
      retryAfter(wait);
      throw new AppError('RATE_LIMITED');
    }
    if (!(await this.mail.reserve())) throw new AppError('EMAIL_UNAVAILABLE');
    const token = await this.tokens.issue(user.id, 'VERIFY_EMAIL');
    this.mail.queue({ userId: user.id, to: user.email, displayName: user.displayName, locale: (user.settings?.locale ?? 'vi') as EmailLocale, purpose: 'VERIFY_EMAIL', token, reserved: true });
    return null;
  }

  /** After the register commit: never fails the registration; does not start the resend window. */
  async sendVerificationOnRegister(user: { id: number; email: string; displayName: string }, locale: EmailLocale): Promise<void> {
    if (!this.mail.isEnabled()) return;
    try {
      const token = await this.tokens.issue(user.id, 'VERIFY_EMAIL');
      this.mail.queue({ userId: user.id, to: user.email, displayName: user.displayName, locale, purpose: 'VERIFY_EMAIL', token });
    } catch {
      this.log.error(JSON.stringify({ purpose: 'VERIFY_EMAIL', userId: user.id, result: 'issue_failed' }));
    }
  }
}
