import type { EmailMessage, EmailProvider } from './email-provider.interface';

export const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';
export const BREVO_TIMEOUT_MS = 10_000;

type Fetch = typeof fetch;

/**
 * Real account email through Brevo's HTTPS API (Railway blocks SMTP). Errors carry a short code only (`HTTP_<status>`,
 * a timeout or a network failure) — never the API key, the recipient, the link or Brevo's response body.
 */
export class BrevoEmailProvider implements EmailProvider {
  readonly name = 'brevo' as const;

  constructor(
    private readonly apiKey: string,
    private readonly fromEmail: string,
    private readonly fromName: string,
    private readonly fetchFn: Fetch = fetch,
  ) {}

  isEnabled(): boolean {
    return true;
  }

  async send(msg: EmailMessage): Promise<void> {
    const res = await this.fetchFn(BREVO_URL, {
      method: 'POST',
      headers: { 'api-key': this.apiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: this.fromName, email: this.fromEmail },
        to: [{ email: msg.to }],
        subject: msg.subject,
        htmlContent: msg.html,
        textContent: msg.text,
      }),
      signal: AbortSignal.timeout(BREVO_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP_${res.status}`);
  }
}
