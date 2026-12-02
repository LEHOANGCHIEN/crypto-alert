import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import { PrismaCallCounterStore } from '../sources/call-counter.store';
import { TestResetRegistry } from '../sources/test-reset.registry';
import { errorCode } from '../sources/source.types';
import { EMAIL_PROVIDER, type EmailProvider, type EmailTokenPurpose } from './email-provider.interface';
import { MockEmailProvider } from './mock.provider';
import { renderEmail, type EmailLocale } from './templates';

export const EMAIL_BUDGET_SOURCE = 'email';
export const SEND_WINDOW_MS = 60_000;
export const LINK_PATH: Record<EmailTokenPurpose, string> = { RESET_PASSWORD: '/reset-password', VERIFY_EMAIL: '/verify-email' };

export type EmailStatus = {
  provider: 'brevo' | 'mock' | 'off';
  status: 'ok' | 'unconfigured' | 'budget_exhausted' | 'unavailable';
  callsToday: number;
  dailyBudget: number;
  lastErrorCode: string | null;
  lastSuccessAt: string | null;
};

const utcDay = (): string => new Date().toISOString().slice(0, 10);

export type QueuedEmail = { userId: number; to: string; displayName: string; locale: EmailLocale; purpose: EmailTokenPurpose; token: string; reserved?: boolean };

/**
 * Account email (decision 7c3 §1): daily budget guard, status for /health, 60 s send windows and the non-blocking send.
 * Logs only `{ purpose, userId, provider, result }` — never the token, the link, the body or the API key.
 */
@Injectable()
export class EmailService implements OnModuleInit {
  private readonly log = new Logger('Email');
  private readonly budget: number;
  private readonly appUrl: string;
  private readonly windows = new Map<string, number>();
  private lastSuccessAt: string | null = null;
  private lastErrorCode: string | null = null;
  private lastFailed = false;
  private exhaustedDay: string | null = null;
  private budgetLoggedDay: string | null = null;

  constructor(
    @Inject(EMAIL_PROVIDER) private readonly provider: EmailProvider,
    config: ConfigService<Env, true>,
    private readonly counters: PrismaCallCounterStore,
    private readonly resets: TestResetRegistry,
  ) {
    this.budget = config.get('EMAIL_DAILY_BUDGET', { infer: true });
    this.appUrl = config.get('APP_PUBLIC_URL', { infer: true });
  }

  onModuleInit(): void {
    this.resets.register(async () => this.reset());
  }

  isEnabled(): boolean {
    return this.provider.isEnabled();
  }

  /** Counts one email against today's budget; false = the provider is off or the budget is used up (the email must not be sent). */
  async reserve(): Promise<boolean> {
    if (!this.isEnabled()) return false;
    if (await this.counters.tryIncrement(EMAIL_BUDGET_SOURCE, utcDay(), this.budget)) return true;
    this.exhaustedDay = utcDay();
    if (this.budgetLoggedDay !== this.exhaustedDay) {
      this.budgetLoggedDay = this.exhaustedDay;
      this.log.warn(`daily email budget (${this.budget}) reached: emails are skipped until the next UTC day`);
    }
    return false;
  }

  /** Renders and sends after the caller has responded: never awaited by a request, never throws. */
  queue(m: QueuedEmail): void {
    void (async () => {
      let result = 'sent';
      try {
        if (!m.reserved && !(await this.reserve())) {
          result = 'skipped';
        } else {
          const link = `${this.appUrl}${LINK_PATH[m.purpose]}#token=${m.token}`;
          const { subject, html, text } = renderEmail({ purpose: m.purpose, locale: m.locale, displayName: m.displayName, link, appUrl: this.appUrl });
          await this.provider.send({ to: m.to, subject, html, text, purpose: m.purpose });
          this.lastSuccessAt = new Date().toISOString();
          this.lastFailed = false;
          this.lastErrorCode = null;
        }
      } catch (e) {
        this.lastFailed = true;
        this.lastErrorCode = errorCode(e);
        result = `failed:${this.lastErrorCode}`;
      }
      this.log.log(JSON.stringify({ purpose: m.purpose, userId: m.userId, provider: this.provider.name, result }));
    })();
  }

  /** 0 = the window was free and now runs for 60 s; otherwise the seconds left. */
  acquireWindow(key: string): number {
    const now = Date.now();
    const until = this.windows.get(key);
    if (until !== undefined && until > now) return Math.ceil((until - now) / 1000);
    this.windows.set(key, now + SEND_WINDOW_MS);
    for (const [k, v] of this.windows) if (v <= now) this.windows.delete(k);
    return 0;
  }

  /** `POST /test/email/reset-limits` (the email rate-limit bucket is cleared by the controller). */
  clearWindows(): void {
    this.windows.clear();
  }

  async status(): Promise<EmailStatus> {
    let callsToday = 0;
    try {
      callsToday = await this.counters.get(EMAIL_BUDGET_SOURCE, utcDay());
    } catch {
      /* db down: reported through `db` */
    }
    let status: EmailStatus['status'] = 'ok';
    if (this.provider.name === 'off') status = 'unconfigured';
    else if (this.exhaustedDay === utcDay()) status = 'budget_exhausted';
    else if (this.lastFailed) status = 'unavailable';
    return { provider: this.provider.name, status, callsToday, dailyBudget: this.budget, lastErrorCode: this.lastErrorCode, lastSuccessAt: this.lastSuccessAt };
  }

  /** `POST /test/reset` */
  reset(): void {
    this.windows.clear();
    this.lastSuccessAt = null;
    this.lastErrorCode = null;
    this.lastFailed = false;
    this.exhaustedDay = null;
    this.budgetLoggedDay = null;
    if (this.provider instanceof MockEmailProvider) this.provider.reset();
  }
}
