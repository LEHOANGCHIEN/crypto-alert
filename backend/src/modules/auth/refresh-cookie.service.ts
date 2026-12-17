import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CookieOptions, Response } from 'express';
import type { Env } from '../../config/env';
import { secureCookies } from '../../common/secure-cookies';

export const REFRESH_COOKIE = 'refresh_token';

/** The one place that knows the refresh cookie's attributes (API.md §1); used by password login and Google sign-in alike. */
@Injectable()
export class RefreshCookieService {
  constructor(private readonly config: ConfigService<Env, true>) {}

  /** HttpOnly; SameSite=Lax; Path=/api/v1/auth; Secure in production or when COOKIE_SECURE. */
  private options(): CookieOptions {
    return { httpOnly: true, sameSite: 'lax', path: '/api/v1/auth', secure: secureCookies(this.config) };
  }

  set(res: Response, token: string): void {
    const days = this.config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true });
    res.cookie(REFRESH_COOKIE, token, { ...this.options(), maxAge: days * 86_400_000 });
  }

  clear(res: Response): void {
    res.clearCookie(REFRESH_COOKIE, this.options());
  }
}
