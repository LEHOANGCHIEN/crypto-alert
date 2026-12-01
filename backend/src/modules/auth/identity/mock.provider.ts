import { randomBytes } from 'node:crypto';
import { IdentityError, type AuthorizationParams, type ExternalIdentity, type IdentityProvider } from './identity-provider.interface';

export const MOCK_AUTHORIZE_PATH = '/api/v1/test/oauth/google/authorize';

export const MOCK_DEFAULT_IDENTITY: ExternalIdentity = { sub: 'g-default', email: 'google.user@gmail.com', emailVerified: true, name: 'Google User' };

/**
 * Test double of Google (`AUTH_GOOGLE_PROVIDER=mock`, API.md §3.8). Its "authorization page" is the test route
 * `GET /test/oauth/google/authorize`, which redirects straight back with a one-time `mock-…` code. Tests choose what the
 * next exchange returns (`setNextIdentity`), make it fail (`failNext`) or switch the provider on and off (`setEnabled`).
 */
export class MockIdentityProvider implements IdentityProvider {
  readonly name = 'mock' as const;
  private enabled = true;
  private next: ExternalIdentity | null = null;
  private failing = false;
  private readonly codes = new Set<string>();

  isEnabled(): boolean {
    return this.enabled;
  }

  authorizationUrl(p: AuthorizationParams): string {
    return `${MOCK_AUTHORIZE_PATH}?${new URLSearchParams({ state: p.state }).toString()}`;
  }

  /** Called by the test authorize route: a fresh single-use code. */
  issueCode(): string {
    const code = `mock-${randomBytes(8).toString('hex')}`;
    this.codes.add(code);
    return code;
  }

  async exchange(code: string): Promise<ExternalIdentity> {
    if (!this.codes.delete(code)) throw new IdentityError('MOCK_UNKNOWN_CODE');
    if (this.failing) {
      this.failing = false;
      throw new IdentityError('MOCK_FAIL_NEXT');
    }
    const identity = this.next ?? MOCK_DEFAULT_IDENTITY;
    this.next = null;
    return { ...identity };
  }

  setNextIdentity(identity: ExternalIdentity): void {
    this.next = { ...identity };
  }

  failNext(): void {
    this.failing = true;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  /** `POST /test/reset`: on, no queued identity, no pending codes. */
  reset(): void {
    this.enabled = true;
    this.next = null;
    this.failing = false;
    this.codes.clear();
  }
}
