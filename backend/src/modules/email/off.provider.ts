import type { EmailMessage, EmailProvider } from './email-provider.interface';

/** Account email switched off (default): nothing is ever sent, `GET /auth/providers` says `email: false`. */
export class OffEmailProvider implements EmailProvider {
  readonly name = 'off' as const;

  isEnabled(): boolean {
    return false;
  }

  async send(_msg: EmailMessage): Promise<void> {
    throw new Error('EMAIL_OFF');
  }
}
