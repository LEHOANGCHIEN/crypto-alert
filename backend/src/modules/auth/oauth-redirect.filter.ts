import { ArgumentsHost, Catch, ExceptionFilter, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { AppError } from '../../common/app-error';

export const loginErrorUrl = (code: 'GOOGLE_AUTH_FAILED' | 'GOOGLE_EMAIL_UNVERIFIED' | 'GOOGLE_NOT_CONFIGURED' | 'RATE_LIMITED' | 'DEMO_READ_ONLY'): string => `/login?error=${code}`;

/**
 * The Google routes answer with redirects only (API.md §3.1.1): any error — the rate limit guard, a failed exchange, a database
 * problem — becomes `302 /login?error=<CODE>`, never a JSON envelope. Only the error class is logged: never a code, token or message.
 */
@Catch()
export class OAuthRedirectFilter implements ExceptionFilter {
  private readonly logger = new Logger('GoogleSignIn');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const limited = exception instanceof AppError && exception.code === 'RATE_LIMITED';
    if (!limited) this.logger.warn(`sign-in failed (${exception instanceof Error ? exception.name : 'unknown'})`);
    if (res.headersSent) return;
    res.setHeader('Cache-Control', 'no-store');
    res.redirect(302, loginErrorUrl(limited ? 'RATE_LIMITED' : 'GOOGLE_AUTH_FAILED'));
  }
}
