import { Controller, Get, Inject, Req, Res, UseFilters, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CookieOptions, Request, Response } from 'express';
import { AppError } from '../../common/app-error';
import type { Env } from '../../config/env';
import { AuthRateLimitGuard } from './auth-rate-limit.guard';
import { GoogleAccountService } from './google-account.service';
import { safeEqual } from './identity/id-token';
import { IDENTITY_PROVIDER, type IdentityProvider } from './identity/identity-provider.interface';
import { sanitizeReturnTo } from './identity/return-to';
import {
  OAUTH_COOKIE,
  OAUTH_COOKIE_MAX_AGE_S,
  OAUTH_COOKIE_PATH,
  codeChallengeS256,
  randomToken,
  signOAuthState,
  verifyOAuthState,
} from './identity/state-cookie';
import { OAuthRedirectFilter, loginErrorUrl } from './oauth-redirect.filter';
import { RefreshCookieService } from './refresh-cookie.service';
import { RefreshTokenService } from './refresh-token.service';
import { secureCookies } from '../../common/secure-cookies';

/**
 * Google sign-in, API.md §3.1.1. Redirects only (never the JSON envelope): the browser follows 302s, the backend alone talks to
 * Google. No token, code, secret or ID token is put in a URL (except Google's own single-use `code` on the callback), a log line or a body.
 */
@Controller('auth/google')
@UseFilters(OAuthRedirectFilter)
export class GoogleAuthController {
  constructor(
    @Inject(IDENTITY_PROVIDER) private readonly identity: IdentityProvider,
    private readonly config: ConfigService<Env, true>,
    private readonly accounts: GoogleAccountService,
    private readonly refreshTokens: RefreshTokenService,
    private readonly refreshCookie: RefreshCookieService,
  ) {}

  /** HttpOnly; SameSite=Lax; Path=/api/v1/auth/google; Secure in production or when COOKIE_SECURE. */
  private cookieOptions(): CookieOptions {
    return { httpOnly: true, sameSite: 'lax', path: OAUTH_COOKIE_PATH, secure: secureCookies(this.config) };
  }

  private secret(): string {
    return this.config.get('OAUTH_STATE_SECRET', { infer: true });
  }

  /** Counts toward the login rate limit (same bucket as login/register); limited → 302 /login?error=RATE_LIMITED (OAuthRedirectFilter). */
  @Get('start')
  @UseGuards(AuthRateLimitGuard)
  start(@Req() req: Request, @Res() res: Response): void {
    res.setHeader('Cache-Control', 'no-store');
    if (!this.identity.isEnabled()) {
      res.redirect(302, loginErrorUrl('GOOGLE_NOT_CONFIGURED'));
      return;
    }
    const state = randomToken();
    const codeVerifier = randomToken();
    const nonce = randomToken();
    const returnTo = sanitizeReturnTo(req.query.returnTo);
    const cookie = signOAuthState({ state, codeVerifier, nonce, returnTo, exp: Date.now() + OAUTH_COOKIE_MAX_AGE_S * 1000 }, this.secret());
    res.cookie(OAUTH_COOKIE, cookie, { ...this.cookieOptions(), maxAge: OAUTH_COOKIE_MAX_AGE_S * 1000 });
    res.redirect(
      302,
      this.identity.authorizationUrl({
        state,
        nonce,
        codeChallenge: codeChallengeS256(codeVerifier),
        redirectUri: this.config.get('GOOGLE_REDIRECT_URI', { infer: true }),
      }),
    );
  }

  @Get('callback')
  async callback(@Req() req: Request, @Res() res: Response): Promise<void> {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const stored = verifyOAuthState(req.cookies?.[OAUTH_COOKIE], this.secret(), Date.now());
    res.clearCookie(OAUTH_COOKIE, this.cookieOptions()); // whatever happens next, the one-time cookie is gone
    const fail = () => res.redirect(302, loginErrorUrl('GOOGLE_AUTH_FAILED'));

    if (!this.identity.isEnabled()) return void res.redirect(302, loginErrorUrl('GOOGLE_NOT_CONFIGURED'));
    const { code, state, error } = req.query;
    if (!stored || error !== undefined || typeof code !== 'string' || code === '' || typeof state !== 'string' || !safeEqual(state, stored.state)) return fail();

    let identity;
    try {
      identity = await this.identity.exchange(code, stored.codeVerifier, this.config.get('GOOGLE_REDIRECT_URI', { infer: true }), stored.nonce);
    } catch {
      return fail();
    }
    if (!identity.emailVerified) return void res.redirect(302, loginErrorUrl('GOOGLE_EMAIL_UNVERIFIED'));

    let userId: number;
    try {
      ({ userId } = await this.accounts.resolve(identity));
    } catch (e) {
      if (e instanceof AppError && e.code === 'DEMO_READ_ONLY') return void res.redirect(302, loginErrorUrl('DEMO_READ_ONLY'));
      throw e;
    }
    const refresh = await this.refreshTokens.issue(userId);
    this.refreshCookie.set(res, refresh.raw);
    res.redirect(302, stored.returnTo);
  }
}
