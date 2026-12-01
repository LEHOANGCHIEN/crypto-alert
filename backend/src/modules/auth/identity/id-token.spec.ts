import { checkIdToken, safeEqual } from './id-token';
import { IdentityError } from './identity-provider.interface';

const CLIENT = 'client-id.apps.googleusercontent.com';
const NONCE = 'n'.repeat(43);
const NOW = 1_800_000_000_000;

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = (payload: unknown) => `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64(payload)}.c2lnbmF0dXJl`;
const good = { iss: 'https://accounts.google.com', aud: CLIENT, exp: NOW / 1000 + 300, nonce: NONCE, sub: '1234567890', email: 'a@b.co', email_verified: true, name: 'Ann Lee' };
const check = (payload: unknown) => checkIdToken(token(payload), { clientId: CLIENT, nonce: NONCE, nowMs: NOW });
const reasonOf = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(IdentityError);
    return (e as IdentityError).reason;
  }
  return 'NO_ERROR';
};

describe('checkIdToken (OIDC Core §3.1.3.7)', () => {
  it('accepts a valid token and returns the identity', () => {
    expect(check(good)).toEqual({ sub: '1234567890', email: 'a@b.co', emailVerified: true, name: 'Ann Lee' });
  });

  it('accepts both Google issuer spellings and rejects any other', () => {
    expect(check({ ...good, iss: 'accounts.google.com' }).sub).toBe('1234567890');
    expect(reasonOf(() => check({ ...good, iss: 'https://evil.example' }))).toBe('ID_TOKEN_ISS');
    expect(reasonOf(() => check({ ...good, iss: undefined }))).toBe('ID_TOKEN_ISS');
    expect(reasonOf(() => check({ ...good, iss: 'https://accounts.google.com/' }))).toBe('ID_TOKEN_ISS');
  });

  it('audience must be our client id (string, or array with a matching azp)', () => {
    expect(reasonOf(() => check({ ...good, aud: 'someone-else' }))).toBe('ID_TOKEN_AUD');
    expect(reasonOf(() => check({ ...good, aud: undefined }))).toBe('ID_TOKEN_AUD');
    expect(reasonOf(() => check({ ...good, aud: 7 }))).toBe('ID_TOKEN_AUD');
    expect(check({ ...good, aud: [CLIENT, 'other'], azp: CLIENT }).sub).toBe('1234567890');
    expect(reasonOf(() => check({ ...good, aud: [CLIENT, 'other'] }))).toBe('ID_TOKEN_AUD');
    expect(reasonOf(() => check({ ...good, aud: [CLIENT, 'other'], azp: 'other' }))).toBe('ID_TOKEN_AUD');
    expect(reasonOf(() => check({ ...good, aud: ['other'], azp: CLIENT }))).toBe('ID_TOKEN_AUD');
    expect(reasonOf(() => check({ ...good, aud: CLIENT, azp: 'other' }))).toBe('ID_TOKEN_AUD');
    expect(check({ ...good, aud: CLIENT, azp: CLIENT }).sub).toBe('1234567890');
  });

  it('rejects an expired or malformed exp', () => {
    expect(reasonOf(() => check({ ...good, exp: NOW / 1000 - 1 }))).toBe('ID_TOKEN_EXP');
    expect(reasonOf(() => check({ ...good, exp: NOW / 1000 }))).toBe('ID_TOKEN_EXP');
    expect(reasonOf(() => check({ ...good, exp: String(NOW / 1000 + 300) }))).toBe('ID_TOKEN_EXP');
    expect(reasonOf(() => check({ ...good, exp: undefined }))).toBe('ID_TOKEN_EXP');
    expect(reasonOf(() => check({ ...good, exp: null }))).toBe('ID_TOKEN_EXP');
  });

  it('nonce must equal the stored one', () => {
    expect(reasonOf(() => check({ ...good, nonce: 'x'.repeat(43) }))).toBe('ID_TOKEN_NONCE');
    expect(reasonOf(() => check({ ...good, nonce: NONCE.slice(1) }))).toBe('ID_TOKEN_NONCE');
    expect(reasonOf(() => check({ ...good, nonce: undefined }))).toBe('ID_TOKEN_NONCE');
    expect(reasonOf(() => check({ ...good, nonce: '' }))).toBe('ID_TOKEN_NONCE');
  });

  it('sub must be a non-empty string of at most 255 characters', () => {
    expect(reasonOf(() => check({ ...good, sub: undefined }))).toBe('ID_TOKEN_SUB');
    expect(reasonOf(() => check({ ...good, sub: '' }))).toBe('ID_TOKEN_SUB');
    expect(reasonOf(() => check({ ...good, sub: 12345 }))).toBe('ID_TOKEN_SUB');
    expect(reasonOf(() => check({ ...good, sub: 's'.repeat(256) }))).toBe('ID_TOKEN_SUB');
    expect(check({ ...good, sub: 's'.repeat(255) }).sub).toHaveLength(255);
  });

  it('email must be present and at most 254 characters', () => {
    expect(reasonOf(() => check({ ...good, email: undefined }))).toBe('ID_TOKEN_EMAIL');
    expect(reasonOf(() => check({ ...good, email: 'e'.repeat(255) }))).toBe('ID_TOKEN_EMAIL');
  });

  it('reports email_verified instead of throwing (true, "true", false, missing)', () => {
    expect(check({ ...good, email_verified: 'true' }).emailVerified).toBe(true);
    expect(check({ ...good, email_verified: false }).emailVerified).toBe(false);
    expect(check({ ...good, email_verified: 'false' }).emailVerified).toBe(false);
    expect(check({ ...good, email_verified: 1 }).emailVerified).toBe(false);
    expect(check({ ...good, email_verified: undefined }).emailVerified).toBe(false);
  });

  it('name is optional', () => {
    expect(check({ ...good, name: undefined }).name).toBeNull();
    expect(check({ ...good, name: '   ' }).name).toBeNull();
    expect(check({ ...good, name: 42 }).name).toBeNull();
  });

  it('rejects malformed tokens', () => {
    const opts = { clientId: CLIENT, nonce: NONCE, nowMs: NOW };
    const reason = (t: unknown) => reasonOf(() => checkIdToken(t, opts));
    expect(reason(undefined)).toBe('ID_TOKEN_MALFORMED');
    expect(reason(null)).toBe('ID_TOKEN_MALFORMED');
    expect(reason(123)).toBe('ID_TOKEN_MALFORMED');
    expect(reason('')).toBe('ID_TOKEN_MALFORMED');
    expect(reason('a.b')).toBe('ID_TOKEN_MALFORMED');
    expect(reason('a.b.c.d')).toBe('ID_TOKEN_MALFORMED');
    expect(reason(`a.${b64(good)}+.c`)).toBe('ID_TOKEN_MALFORMED'); // not base64url
    expect(reason(`a.${Buffer.from('not json').toString('base64url')}.c`)).toBe('ID_TOKEN_MALFORMED');
    expect(reason(`a.${b64('a string')}.c`)).toBe('ID_TOKEN_MALFORMED');
    expect(reason(`a.${b64(null)}.c`)).toBe('ID_TOKEN_MALFORMED');
    expect(reason(`a.${b64([good])}.c`)).toBe('ID_TOKEN_MALFORMED');
  });

  it('an error reason never contains the token', () => {
    const t = token({ ...good, nonce: 'wrong' });
    const reason = reasonOf(() => checkIdToken(t, { clientId: CLIENT, nonce: NONCE, nowMs: NOW }));
    expect(t).not.toContain(reason);
    expect(reason).toMatch(/^ID_TOKEN_[A-Z]+$/);
  });
});

describe('safeEqual', () => {
  it('compares equal-length strings and refuses different lengths without throwing', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
    expect(safeEqual('', '')).toBe(true);
  });
});
