import { expect, type APIRequestContext, type Page } from '@playwright/test';

/** What the mock Google returns for the next sign-in (API.md §3.8). The email is kept exactly as given. */
export type GoogleIdentity = { sub: string; email: string; emailVerified: boolean; name?: string };

async function post(request: APIRequestContext, path: string, data?: unknown): Promise<void> {
  const res = await request.post(`/api/v1/test/oauth/google/${path}`, data === undefined ? {} : { data });
  if (!res.ok()) throw new Error(`test/oauth/google/${path} failed: HTTP ${res.status()}`);
}

export const nextGoogleIdentity = (request: APIRequestContext, identity: GoogleIdentity) => post(request, 'next-identity', identity);
export const failNextGoogle = (request: APIRequestContext) => post(request, 'fail-next');
export const setGoogleEnabled = (request: APIRequestContext, enabled: boolean) => post(request, 'enabled', { enabled });

/** Clicks "Continue with Google" on /login (guest) and waits until the browser is back and logged in. */
export async function googleSignIn(page: Page): Promise<void> {
  await page.goto('/login');
  await expect(page.getByTestId('page-login')).toBeVisible();
  await page.getByTestId('google-button').click();
  await expect(page.getByTestId('user-menu')).toBeVisible();
}

/** Opens the Google start URL directly (what the button links to) without caring where the redirects end. */
export const GOOGLE_START = '/api/v1/auth/google/start';

export const VI_OAUTH = {
  GOOGLE_AUTH_FAILED: 'Đăng nhập bằng Google không thành công, vui lòng thử lại.',
  GOOGLE_EMAIL_UNVERIFIED: 'Email của tài khoản Google này chưa được xác minh nên không thể đăng nhập.',
  GOOGLE_NOT_CONFIGURED: 'Đăng nhập bằng Google hiện chưa được bật.',
  CONTINUE: 'Tiếp tục với Google',
  SET_DONE: 'Đã đặt mật khẩu.',
  SIGNED_IN_WITH_GOOGLE: 'Đăng nhập bằng Google',
};

/** Set-Cookie header values of a response (a fetch `headers()` map would merge them into one string). */
export const setCookieHeaders = (res: { headersArray(): { name: string; value: string }[] }): string[] =>
  res.headersArray().filter((h) => h.name.toLowerCase() === 'set-cookie').map((h) => h.value);
