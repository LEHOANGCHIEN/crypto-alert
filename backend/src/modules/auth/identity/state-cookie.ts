import { createHash, createHmac, randomBytes } from 'node:crypto';
import { safeEqual } from './id-token';

export const OAUTH_COOKIE = 'oauth_google';
export const OAUTH_COOKIE_PATH = '/api/v1/auth/google';
export const OAUTH_COOKIE_MAX_AGE_S = 600;

/** Everything the callback needs to trust the answer: kept in a signed cookie, never in a URL or the database. */
export type OAuthState = {
  state: string;
  codeVerifier: string;
  nonce: string;
  returnTo: string;
  /** Epoch ms after which the cookie is refused (issue time + 600 s), independent of the browser's Max-Age. */
  exp: number;
};

const B64URL = /^[A-Za-z0-9_-]+$/;

const mac = (payloadB64: string, secret: string): string => createHmac('sha256', secret).update(payloadB64).digest('base64url');

/** `base64url(JSON payload) + "." + base64url(HMAC-SHA256(secret, base64url payload))`. */
export function signOAuthState(s: OAuthState, secret: string): string {
  const payload = Buffer.from(JSON.stringify(s)).toString('base64url');
  return `${payload}.${mac(payload, secret)}`;
}

/** Returns the state only for a well-formed, correctly signed, unexpired cookie; otherwise `null`. Constant-time signature compare. */
export function verifyOAuthState(value: unknown, secret: string, nowMs: number): OAuthState | null {
  if (typeof value !== 'string') return null;
  const parts = value.split('.');
  if (parts.length !== 2 || !parts.every((p) => B64URL.test(p))) return null;
  if (!safeEqual(parts[1], mac(parts[0], secret))) return null;
  let o: unknown;
  try {
    o = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (typeof o !== 'object' || o === null) return null;
  const s = o as Record<string, unknown>;
  if (typeof s.state !== 'string' || typeof s.codeVerifier !== 'string' || typeof s.nonce !== 'string' || typeof s.returnTo !== 'string' || typeof s.exp !== 'number') return null;
  if (!Number.isFinite(s.exp) || s.exp <= nowMs) return null;
  return { state: s.state, codeVerifier: s.codeVerifier, nonce: s.nonce, returnTo: s.returnTo, exp: s.exp };
}

/** 32 random bytes as base64url (state, PKCE code verifier, nonce). */
export const randomToken = (): string => randomBytes(32).toString('base64url');

/** PKCE S256: `base64url(SHA-256(verifier))`. */
export const codeChallengeS256 = (verifier: string): string => createHash('sha256').update(verifier).digest('base64url');
