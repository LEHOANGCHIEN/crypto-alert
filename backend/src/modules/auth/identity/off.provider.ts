import { IdentityError, type IdentityProvider } from './identity-provider.interface';

/** `AUTH_GOOGLE_PROVIDER=off` (the default): Google sign-in does not exist; the buttons stay hidden. */
export class OffIdentityProvider implements IdentityProvider {
  readonly name = 'off' as const;

  isEnabled(): boolean {
    return false;
  }

  authorizationUrl(): string {
    throw new IdentityError('PROVIDER_OFF');
  }

  exchange(): Promise<never> {
    return Promise.reject(new IdentityError('PROVIDER_OFF'));
  }
}
