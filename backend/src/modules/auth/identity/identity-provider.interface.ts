/** DI token of the sign-in identity provider (`AUTH_GOOGLE_PROVIDER`: google | mock | off). Google is only ever reached through this interface. */
export const IDENTITY_PROVIDER = Symbol('IDENTITY_PROVIDER');

export type AuthorizationParams = {
  state: string;
  nonce: string;
  /** PKCE S256 challenge of the code verifier kept in the signed `oauth_google` cookie. */
  codeChallenge: string;
  redirectUri: string;
};

/** What a successful code exchange tells us about the person. `emailVerified` is judged by the caller. */
export type ExternalIdentity = {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
};

/** Thrown by providers on any failure. Carries a short reason only — never a token, code, secret or provider response body. */
export class IdentityError extends Error {
  constructor(readonly reason: string) {
    super(reason);
    this.name = 'IdentityError';
  }
}

export interface IdentityProvider {
  readonly name: 'google' | 'mock' | 'off';
  /** `GET /auth/providers` → `{ google: isEnabled() }`; `start` refuses when false. */
  isEnabled(): boolean;
  authorizationUrl(params: AuthorizationParams): string;
  /** Trades the one-time code for the identity. `nonce` is the value stored at `start`; the Google provider checks it inside the ID token. */
  exchange(code: string, codeVerifier: string, redirectUri: string, nonce: string): Promise<ExternalIdentity>;
}
