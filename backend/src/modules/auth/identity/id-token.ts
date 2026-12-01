import { timingSafeEqual } from 'node:crypto';
import { IdentityError, type ExternalIdentity } from './identity-provider.interface';

export const GOOGLE_ISSUERS: readonly string[] = ['https://accounts.google.com', 'accounts.google.com'];

const B64URL = /^[A-Za-z0-9_-]+$/;

/** Constant-time string comparison (length is not a secret here: it is checked first). */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);

/**
 * OIDC Core §3.1.3.7 checks on an ID token that was received directly from the token endpoint over TLS (ADR-18): only the
 * payload is decoded, the signature is not verified. Throws `IdentityError` (reason only, never the token) when `iss`, `aud`,
 * `exp`, `nonce`, `sub` or `email` fail. `email_verified` is reported, not enforced here (the caller decides).
 */
export function checkIdToken(idToken: unknown, expected: { clientId: string; nonce: string; nowMs: number }): ExternalIdentity {
  if (typeof idToken !== 'string') throw new IdentityError('ID_TOKEN_MALFORMED');
  const parts = idToken.split('.');
  if (parts.length !== 3 || !parts.every((p) => B64URL.test(p))) throw new IdentityError('ID_TOKEN_MALFORMED');
  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    throw new IdentityError('ID_TOKEN_MALFORMED');
  }
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) throw new IdentityError('ID_TOKEN_MALFORMED');
  const c = payload as Record<string, unknown>;

  if (typeof c.iss !== 'string' || !GOOGLE_ISSUERS.includes(c.iss)) throw new IdentityError('ID_TOKEN_ISS');

  const aud = c.aud;
  if (typeof aud === 'string') {
    if (aud !== expected.clientId) throw new IdentityError('ID_TOKEN_AUD');
  } else if (Array.isArray(aud)) {
    if (!aud.includes(expected.clientId) || c.azp !== expected.clientId) throw new IdentityError('ID_TOKEN_AUD');
  } else {
    throw new IdentityError('ID_TOKEN_AUD');
  }
  if (c.azp !== undefined && c.azp !== expected.clientId) throw new IdentityError('ID_TOKEN_AUD');

  if (typeof c.exp !== 'number' || !Number.isFinite(c.exp) || c.exp * 1000 <= expected.nowMs) throw new IdentityError('ID_TOKEN_EXP');

  const nonce = str(c.nonce);
  if (nonce === null || !safeEqual(nonce, expected.nonce)) throw new IdentityError('ID_TOKEN_NONCE');

  const sub = str(c.sub);
  if (sub === null || sub.length > 255) throw new IdentityError('ID_TOKEN_SUB');

  const email = str(c.email);
  if (email === null || email.length > 254) throw new IdentityError('ID_TOKEN_EMAIL');

  const name = typeof c.name === 'string' && c.name.trim().length > 0 ? c.name : null;
  return { sub, email, emailVerified: c.email_verified === true || c.email_verified === 'true', name };
}
