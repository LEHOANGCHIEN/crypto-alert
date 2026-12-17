import type { RequestHandler } from 'express';
import helmet from 'helmet';
import { isIP } from 'node:net';

/**
 * Security headers of every answer (ARCHITECTURE §6 "HTTP hardening"). Everything the app loads comes from its own origin, except
 * the images of news articles (any publisher host). `style-src 'unsafe-inline'`: Lightweight Charts adds a `<style>` for its
 * attribution logo. Google sign-in is a top-level navigation, so it needs no source. HSTS and the HTTPS upgrade only in
 * production: local runs and tests are plain http.
 */
export const securityHeaders = (production: boolean): RequestHandler =>
  helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        mediaSrc: ["'self'"],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        ...(production ? { upgradeInsecureRequests: [] } : {}),
      },
    },
    strictTransportSecurity: production ? {} : false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    xFrameOptions: { action: 'deny' },
  }) as RequestHandler;

/**
 * Only used behind a proxy (`TRUST_PROXY_HOPS` > 0). Railway's edge writes the visitor's address into `X-Real-IP` and does not
 * promise a fixed number of `X-Forwarded-For` hops, so that header decides `req.ip` — the key of every per-IP rate limit.
 */
export const realClientIp: RequestHandler = (req, _res, next) => {
  const ip = req.headers['x-real-ip'];
  if (typeof ip === 'string' && isIP(ip) !== 0) Object.defineProperty(req, 'ip', { value: ip, configurable: true });
  next();
};
