import { expect, type APIRequestContext } from '@playwright/test';

export const APP_URL = 'http://localhost:3100';

/** What the mock email provider "sent" (API.md §3.8), newest first. */
export type OutboxMessage = { to: string; subject: string; text: string; purpose: 'VERIFY_EMAIL' | 'RESET_PASSWORD'; link: string | null; sentAt: string };

export async function outbox(request: APIRequestContext): Promise<OutboxMessage[]> {
  const res = await request.get('/api/v1/test/email/outbox');
  if (!res.ok()) throw new Error(`test/email/outbox failed: HTTP ${res.status()}`);
  return ((await res.json()) as { data: { messages: OutboxMessage[] } }).data.messages;
}

/** Waits for the state, not for time: emails are sent after the HTTP response, so the outbox fills a moment later. */
export async function waitForOutbox(request: APIRequestContext, count: number): Promise<OutboxMessage[]> {
  await expect.poll(async () => (await outbox(request)).length, { message: `outbox should hold ${count} message(s)` }).toBeGreaterThanOrEqual(count);
  return outbox(request);
}

async function post(request: APIRequestContext, path: string, data?: unknown): Promise<void> {
  const res = await request.post(`/api/v1/test/email/${path}`, data === undefined ? {} : { data });
  if (!res.ok()) throw new Error(`test/email/${path} failed: HTTP ${res.status()}`);
}
export const setEmailEnabled = (request: APIRequestContext, enabled: boolean) => post(request, 'enabled', { enabled });
export const expireTokens = (request: APIRequestContext, email: string) => post(request, 'expire-tokens', { email });
/** Clears the 60 s send windows and the `email` rate-limit bucket so a test never waits. */
export const resetLimits = (request: APIRequestContext) => post(request, 'reset-limits');

export const tokenOf = (link: string): string => new URL(link).hash.replace('#token=', '');

export const forgotApi = (request: APIRequestContext, email: string) => request.post('/api/v1/auth/forgot-password', { data: { email } });

export const VI_EMAIL = {
  SENT: 'Nếu email này có tài khoản, chúng tôi đã gửi liên kết đặt lại mật khẩu.',
  RESET_SUCCESS: 'Đã đặt lại mật khẩu. Hãy đăng nhập bằng mật khẩu mới.',
  EMAIL_TOKEN_INVALID: 'Liên kết không hợp lệ hoặc đã hết hạn. Hãy yêu cầu một liên kết mới.',
  EMAIL_UNAVAILABLE: 'Chức năng gửi email hiện chưa được bật.',
  RESENT: 'Đã gửi email xác minh mới.',
  PASSWORD_WEAK: 'Mật khẩu phải có ít nhất một chữ cái và một chữ số.',
  UNVERIFIED: 'Chưa xác minh',
  RESET_SUBJECT: 'Đặt lại mật khẩu Crypto Alert',
};
export const EN_EMAIL = {
  BANNER: 'Your email is not verified.',
  VERIFIED_PAGE: 'Email verified.',
  VERIFIED: 'Verified',
  TOKEN_INVALID: 'This link is invalid or has expired. Request a new one.',
  VERIFY_SUBJECT: 'Verify your Crypto Alert email',
};
