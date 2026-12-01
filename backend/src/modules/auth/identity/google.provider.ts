import { checkIdToken } from './id-token';
import { IdentityError, type AuthorizationParams, type ExternalIdentity, type IdentityProvider } from './identity-provider.interface';

export const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const GOOGLE_TOKEN_TIMEOUT_MS = 10_000;

type Fetch = typeof fetch;

/**
 * Real Google sign-in: authorization code + PKCE + OIDC ID token. Scopes `openid email profile` only; no Google access or
 * refresh token is kept. Error messages never contain the code, the client secret, the ID token or Google's response.
 */
export class GoogleIdentityProvider implements IdentityProvider {
  readonly name = 'google' as const;

  constructor(
    private readonly clientId: string,
    private readonly clientSecret: string,
    private readonly redirectUri: string,
    private readonly fetchFn: Fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {}

  /** Empty client id / secret / redirect URI means "not configured": the provider behaves as off. */
  isEnabled(): boolean {
    return this.clientId !== '' && this.clientSecret !== '' && this.redirectUri !== '';
  }

  authorizationUrl(p: AuthorizationParams): string {
    const q = new URLSearchParams({
      response_type: 'code',
      scope: 'openid email profile',
      prompt: 'select_account',
      client_id: this.clientId,
      redirect_uri: p.redirectUri,
      state: p.state,
      nonce: p.nonce,
      code_challenge: p.codeChallenge,
      code_challenge_method: 'S256',
    });
    return `${GOOGLE_AUTH_URL}?${q.toString()}`;
  }

  async exchange(code: string, codeVerifier: string, redirectUri: string, nonce: string): Promise<ExternalIdentity> {
    let res: Response;
    try {
      res = await this.fetchFn(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: redirectUri,
          client_id: this.clientId,
          client_secret: this.clientSecret,
          code_verifier: codeVerifier,
        }),
        signal: AbortSignal.timeout(GOOGLE_TOKEN_TIMEOUT_MS),
      });
    } catch {
      throw new IdentityError('TOKEN_REQUEST_FAILED');
    }
    if (!res.ok) throw new IdentityError('TOKEN_EXCHANGE_REJECTED');
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      throw new IdentityError('TOKEN_RESPONSE_INVALID');
    }
    const idToken = typeof body === 'object' && body !== null ? (body as Record<string, unknown>).id_token : undefined;
    if (typeof idToken !== 'string' || idToken.length === 0) throw new IdentityError('TOKEN_RESPONSE_INVALID');
    return checkIdToken(idToken, { clientId: this.clientId, nonce, nowMs: this.now() });
  }
}
