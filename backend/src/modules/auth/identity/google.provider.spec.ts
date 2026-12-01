import { GOOGLE_TOKEN_TIMEOUT_MS, GOOGLE_TOKEN_URL, GoogleIdentityProvider } from './google.provider';
import { IdentityError } from './identity-provider.interface';

const CLIENT = 'client-id.apps.googleusercontent.com';
const SECRET = 'GOCSPX-super-secret-value';
const REDIRECT = 'http://localhost:5173/api/v1/auth/google/callback';
const NONCE = 'n'.repeat(43);
const NOW = 1_800_000_000_000;

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const idToken = (over: Record<string, unknown> = {}) =>
  `${b64({ alg: 'RS256' })}.${b64({ iss: 'https://accounts.google.com', aud: CLIENT, exp: NOW / 1000 + 300, nonce: NONCE, sub: 'g-1', email: 'a@b.co', email_verified: true, name: 'Ann', ...over })}.c2ln`;
const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function make(fetchFn: jest.Mock) {
  return new GoogleIdentityProvider(CLIENT, SECRET, REDIRECT, fetchFn as unknown as typeof fetch, () => NOW);
}

describe('GoogleIdentityProvider', () => {
  it('is enabled only with client id, secret and redirect URI', () => {
    expect(make(jest.fn()).isEnabled()).toBe(true);
    expect(new GoogleIdentityProvider('', SECRET, REDIRECT).isEnabled()).toBe(false);
    expect(new GoogleIdentityProvider(CLIENT, '', REDIRECT).isEnabled()).toBe(false);
    expect(new GoogleIdentityProvider(CLIENT, SECRET, '').isEnabled()).toBe(false);
  });

  it('builds the authorization URL with exactly the documented parameters', () => {
    const url = new URL(make(jest.fn()).authorizationUrl({ state: 'st', nonce: 'no', codeChallenge: 'ch', redirectUri: REDIRECT }));
    expect(`${url.origin}${url.pathname}`).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: 'code',
      scope: 'openid email profile',
      prompt: 'select_account',
      client_id: CLIENT,
      redirect_uri: REDIRECT,
      state: 'st',
      nonce: 'no',
      code_challenge: 'ch',
      code_challenge_method: 'S256',
    });
    expect(url.toString()).not.toContain(SECRET);
  });

  it('exchanges the code (form POST with PKCE verifier and a 10 s timeout) and checks the ID token', async () => {
    const fetchFn = jest.fn().mockResolvedValue(jsonResponse({ id_token: idToken(), access_token: 'ignored' }));
    const identity = await make(fetchFn).exchange('the-code', 'the-verifier', REDIRECT, NONCE);
    expect(identity).toEqual({ sub: 'g-1', email: 'a@b.co', emailVerified: true, name: 'Ann' });
    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(GOOGLE_TOKEN_URL);
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'content-type': 'application/x-www-form-urlencoded' });
    expect(Object.fromEntries(init.body as URLSearchParams)).toEqual({
      grant_type: 'authorization_code',
      code: 'the-code',
      redirect_uri: REDIRECT,
      client_id: CLIENT,
      client_secret: SECRET,
      code_verifier: 'the-verifier',
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(GOOGLE_TOKEN_TIMEOUT_MS).toBe(10_000);
  });

  it('fails on a network error, a non-200 answer, a missing id_token and invalid JSON — without leaking anything', async () => {
    const reasons: string[] = [];
    for (const f of [
      jest.fn().mockRejectedValue(new Error(`boom ${SECRET}`)),
      jest.fn().mockResolvedValue(jsonResponse({ error: 'invalid_grant', detail: SECRET }, 400)),
      jest.fn().mockResolvedValue(jsonResponse({ access_token: 'x' })),
      jest.fn().mockResolvedValue(jsonResponse({ id_token: '' })),
      jest.fn().mockResolvedValue(new Response('not json', { status: 200 })),
    ]) {
      try {
        await make(f).exchange('c', 'v', REDIRECT, NONCE);
        reasons.push('NO_ERROR');
      } catch (e) {
        expect(e).toBeInstanceOf(IdentityError);
        reasons.push((e as IdentityError).reason);
        expect((e as Error).message).not.toContain(SECRET);
      }
    }
    expect(reasons).toEqual(['TOKEN_REQUEST_FAILED', 'TOKEN_EXCHANGE_REJECTED', 'TOKEN_RESPONSE_INVALID', 'TOKEN_RESPONSE_INVALID', 'TOKEN_RESPONSE_INVALID']);
  });

  it('rejects an ID token with a wrong nonce, audience or an expired exp', async () => {
    for (const over of [{ nonce: 'other' }, { aud: 'other-client' }, { exp: NOW / 1000 - 5 }]) {
      const f = jest.fn().mockResolvedValue(jsonResponse({ id_token: idToken(over) }));
      await expect(make(f).exchange('c', 'v', REDIRECT, NONCE)).rejects.toBeInstanceOf(IdentityError);
    }
  });
});
