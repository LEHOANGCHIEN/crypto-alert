/** DI token of the account-email provider (`EMAIL_PROVIDER`: brevo | mock | off). Email is only ever sent through this interface. */
export const EMAIL_PROVIDER = Symbol('EMAIL_PROVIDER');

export type EmailTokenPurpose = 'VERIFY_EMAIL' | 'RESET_PASSWORD';

export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  purpose: EmailTokenPurpose;
};

export interface EmailProvider {
  readonly name: 'brevo' | 'mock' | 'off';
  /** `GET /auth/providers` → `{ email: isEnabled() }`. */
  isEnabled(): boolean;
  /** Throws on failure (`HTTP_<status>`, timeout, network). The message never contains the key, the link or the body. */
  send(msg: EmailMessage): Promise<void>;
}
