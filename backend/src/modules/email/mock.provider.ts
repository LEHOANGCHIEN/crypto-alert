import type { EmailMessage, EmailProvider, EmailTokenPurpose } from './email-provider.interface';

export const MOCK_OUTBOX_MAX = 50;

export type OutboxMessage = { to: string; subject: string; text: string; purpose: EmailTokenPurpose; link: string | null; sentAt: string };

const LINK_RE = /https?:\/\/[^\s"<>]+#token=[A-Za-z0-9_-]+/;

/** Test double of Brevo (`EMAIL_PROVIDER=mock`, API.md §3.8): an in-memory outbox, newest first, at most 50 messages. */
export class MockEmailProvider implements EmailProvider {
  readonly name = 'mock' as const;
  private enabled = true;
  private failing = false;
  private delayMs = 0;
  private readonly box: OutboxMessage[] = [];

  isEnabled(): boolean {
    return this.enabled;
  }

  async send(msg: EmailMessage): Promise<void> {
    if (this.delayMs > 0) await new Promise((r) => setTimeout(r, this.delayMs));
    if (this.failing) {
      this.failing = false;
      throw new Error('HTTP_503');
    }
    this.box.unshift({ to: msg.to, subject: msg.subject, text: msg.text, purpose: msg.purpose, link: LINK_RE.exec(msg.text)?.[0] ?? null, sentAt: new Date().toISOString() });
    if (this.box.length > MOCK_OUTBOX_MAX) this.box.length = MOCK_OUTBOX_MAX;
  }

  outbox(): OutboxMessage[] {
    return this.box.map((m) => ({ ...m }));
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  /** Integration tests only: the next send throws (a provider outage). */
  failNext(): void {
    this.failing = true;
  }

  /** Integration tests only: every send waits this long before it completes (proves requests never wait on the provider). */
  setSendDelay(ms: number): void {
    this.delayMs = ms;
  }

  /** `POST /test/reset`: on, empty outbox, no failure, no delay. */
  reset(): void {
    this.enabled = true;
    this.failing = false;
    this.delayMs = 0;
    this.box.length = 0;
  }
}
