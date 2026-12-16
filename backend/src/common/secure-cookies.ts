import type { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';

/** Cookies are always `Secure` in production; elsewhere `COOKIE_SECURE` decides (local runs are plain http). */
export const secureCookies = (config: ConfigService<Env, true>): boolean => config.get('NODE_ENV', { infer: true }) === 'production' || config.get('COOKIE_SECURE', { infer: true });
