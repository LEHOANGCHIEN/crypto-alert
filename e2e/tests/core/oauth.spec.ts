import { test, expect, type Page, type Response } from '@playwright/test';
import { resetApp } from '../../helpers/reset';
import { appToast } from '../../helpers/toast';
import { DEMO, VI, loginViaUi, logoutViaUi } from '../../helpers/auth';
import { GOOGLE_START, VI_OAUTH, failNextGoogle, googleSignIn, nextGoogleIdentity, setCookieHeaders, setGoogleEnabled } from '../../helpers/oauth';

test.beforeEach(async ({ request }) => resetApp(request));

type Me = { id: number; email: string; displayName: string; hasPassword: boolean; identities: string[] };
const isMe = (r: Response) => r.url().endsWith('/api/v1/users/me') && r.request().method() === 'GET';
const meOf = async (r: Response) => ((await r.json()) as { data: Me }).data;
const hasRefreshCookie = async (page: Page) => (await page.context().cookies()).some((c) => c.name === 'refresh_token');
/** The app's own address: after a redirect chain the browser must still be on it, never on another host. */
const sameOrigin = (page: Page, baseURL: string | undefined) => expect(new URL(page.url()).origin).toBe(new URL(baseURL!).origin);

test('AC-OAUTH-01 continue with Google creates an account and returns to the requested page', async ({ page, request }) => {
  // The button exists on /login and /register (Google mark from simple-icons, translated label).
  for (const path of ['/login', '/register']) {
    await page.goto(path);
    const button = page.getByTestId('google-button');
    await expect(button).toBeVisible();
    await expect(button).toHaveText(VI_OAUTH.CONTINUE);
    await expect(button.locator('svg[data-icon="google"]')).toHaveCount(1);
  }

  // A guest opens /alerts → /login → Google → back on /alerts, logged in.
  await page.goto('/alerts');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('page-login')).toBeVisible();
  await nextGoogleIdentity(request, { sub: 'g-new', email: 'new.user@gmail.com', emailVerified: true, name: 'New User' });
  const me = page.waitForResponse(isMe);
  await page.getByTestId('google-button').click();
  await expect(page).toHaveURL(/\/alerts$/);
  await expect(page.getByTestId('user-display-name')).toHaveText('New User');
  expect(await meOf(await me)).toMatchObject({ email: 'new.user@gmail.com', displayName: 'New User', hasPassword: false, identities: ['google'] });

  // No token or code anywhere in the final URL.
  const url = new URL(page.url());
  expect(url.pathname).toBe('/alerts');
  expect(url.search).toBe('');
  expect(url.hash).toBe('');
  expect(page.url()).not.toMatch(/code|token|state|access/i);

  // The session survives a reload.
  const again = page.waitForResponse(isMe);
  await page.reload();
  expect(await meOf(await again)).toMatchObject({ displayName: 'New User', hasPassword: false, identities: ['google'] });
  await expect(page.getByTestId('user-display-name')).toHaveText('New User');
  await expect(page).toHaveURL(/\/alerts$/);
});

test('AC-OAUTH-02 verified email links to the existing account, unverified is refused', async ({ page, request }) => {
  // Same verified email in another letter case → the existing demo account (same id, data intact, password kept).
  const login = await request.post('/api/v1/auth/login', { data: { email: DEMO.email, password: DEMO.password } });
  const demoId = ((await login.json()) as { data: { user: Me } }).data.user.id;
  await nextGoogleIdentity(request, { sub: 'g-demo', email: 'Demo@Example.com', emailVerified: true });
  const me = page.waitForResponse(isMe);
  await page.goto('/login');
  await expect(page.getByTestId('page-login')).toBeVisible();
  await page.getByTestId('google-button').click();
  await expect(page.getByTestId('user-display-name')).toHaveText(DEMO.displayName);
  const linked = await meOf(await me);
  expect(linked).toMatchObject({ id: demoId, email: DEMO.email, hasPassword: true, identities: ['google'] });
  const token = ((await (await page.request.post('/api/v1/auth/refresh')).json()) as { data: { accessToken: string } }).data.accessToken;
  const auth = { Authorization: `Bearer ${token}` };
  const alerts = ((await (await page.request.get('/api/v1/alerts', { headers: auth })).json()) as { data: { symbol: string }[] }).data;
  expect(alerts.map((a) => a.symbol).sort()).toEqual(['BTCUSDT', 'ETHUSDT', 'SOLUSDT']);
  const watchlist = ((await (await page.request.get('/api/v1/watchlist', { headers: auth })).json()) as { data: { symbol: string }[] }).data;
  expect(watchlist.map((w) => w.symbol)).toEqual(['BTCUSDT', 'ETHUSDT', 'SOLUSDT']);

  // A later Google login with the same sub but another email still opens the demo account.
  await logoutViaUi(page);
  await page.goto('/login');
  await expect(page.getByTestId('page-login')).toBeVisible();
  await nextGoogleIdentity(request, { sub: 'g-demo', email: 'other@gmail.com', emailVerified: true });
  const meAgain = page.waitForResponse(isMe);
  await page.getByTestId('google-button').click();
  await expect(page.getByTestId('user-display-name')).toHaveText(DEMO.displayName);
  expect((await meOf(await meAgain)).id).toBe(demoId);

  // Unverified email, unknown address: back on /login with the translated message; no account, no session.
  await resetApp(request);
  await page.context().clearCookies();
  await nextGoogleIdentity(request, { sub: 'g-unverified', email: 'unverified@gmail.com', emailVerified: false });
  await page.goto('/login');
  await expect(page.getByTestId('page-login')).toBeVisible();
  await page.getByTestId('google-button').click();
  await expect(page.getByTestId('form-error')).toHaveText(VI_OAUTH.GOOGLE_EMAIL_UNVERIFIED);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('user-menu')).toHaveCount(0);
  expect(await hasRefreshCookie(page)).toBe(false);
  // nothing was created: registering that very email still works
  const reg = await request.post('/api/v1/auth/register', { data: { email: 'unverified@gmail.com', password: 'Passw0rdX1', displayName: 'Unverified User' } });
  expect(reg.status()).toBe(201);

  // Unverified email of an existing account: refused, not linked, the password account is untouched.
  await resetApp(request);
  await page.context().clearCookies();
  await nextGoogleIdentity(request, { sub: 'g-unverified-demo', email: DEMO.email, emailVerified: false });
  await page.goto('/login');
  await expect(page.getByTestId('page-login')).toBeVisible();
  await page.getByTestId('google-button').click();
  await expect(page.getByTestId('form-error')).toHaveText(VI_OAUTH.GOOGLE_EMAIL_UNVERIFIED);
  await expect(page.getByTestId('user-menu')).toHaveCount(0);
  expect(await hasRefreshCookie(page)).toBe(false);
  const demo = await request.post('/api/v1/auth/login', { data: { email: DEMO.email, password: DEMO.password } });
  expect(demo.status()).toBe(200);
  expect(((await demo.json()) as { data: { user: Me } }).data.user.identities).toEqual([]);
});

test('AC-OAUTH-03 state, cookie, returnTo and rate-limit protections', async ({ page, request, baseURL }) => {
  // The one-time cookie: httpOnly, SameSite=Lax, Path, Max-Age ≤ 600; cleared by the callback.
  const start = await request.get(`${GOOGLE_START}?returnTo=%2Falerts`, { maxRedirects: 0 });
  expect(start.status()).toBe(302);
  const cookie = setCookieHeaders(start).find((c) => c.startsWith('oauth_google='))!;
  expect(cookie).toMatch(/HttpOnly/i);
  expect(cookie).toMatch(/SameSite=Lax/i);
  expect(cookie).toMatch(/Path=\/api\/v1\/auth\/google(;|$)/);
  const maxAge = Number(/Max-Age=(\d+)/i.exec(cookie)?.[1]);
  expect(maxAge).toBeGreaterThan(0);
  expect(maxAge).toBeLessThanOrEqual(600);
  const authorized = await request.get(start.headers().location, { maxRedirects: 0 });
  const callbackUrl = authorized.headers().location;
  const ok = await request.get(callbackUrl, { maxRedirects: 0 });
  expect(ok.headers().location).toBe('/alerts');
  const okCookies = setCookieHeaders(ok);
  expect(okCookies.find((c) => c.startsWith('oauth_google='))).toMatch(/^oauth_google=;.*Path=\/api\/v1\/auth\/google.*Expires=Thu, 01 Jan 1970/i);
  expect(okCookies.some((c) => c.startsWith('refresh_token='))).toBe(true);

  // Wrong state (valid cookie): refused, no refresh cookie, nothing written.
  await resetApp(request);
  const s2 = await request.get(GOOGLE_START, { maxRedirects: 0 });
  const a2 = await request.get(s2.headers().location, { maxRedirects: 0 });
  const wrong = new URL(a2.headers().location, 'http://app.test');
  wrong.searchParams.set('state', 'not-the-state');
  const refused = await request.get(wrong.pathname + wrong.search, { maxRedirects: 0 });
  expect(refused.headers().location).toBe('/login?error=GOOGLE_AUTH_FAILED');
  expect(setCookieHeaders(refused).some((c) => c.startsWith('refresh_token='))).toBe(false);
  expect(setCookieHeaders(refused).find((c) => c.startsWith('oauth_google='))).toMatch(/^oauth_google=;/);

  // Wrong state in a real browser (valid cookie, tampered state): the translated message on /login, no session.
  // page.request shares the browser's cookie jar, so the oauth_google cookie of this start belongs to the page.
  const s3 = await page.request.get(GOOGLE_START, { maxRedirects: 0 });
  const a3 = await page.request.get(s3.headers().location, { maxRedirects: 0 });
  const tampered = new URL(a3.headers().location, 'http://app.test');
  tampered.searchParams.set('state', 'not-the-state');
  await page.goto(tampered.pathname + tampered.search);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('form-error')).toHaveText(VI_OAUTH.GOOGLE_AUTH_FAILED);
  await expect(page.getByTestId('user-menu')).toHaveCount(0);
  expect(await hasRefreshCookie(page)).toBe(false);

  // No oauth_google cookie at all (fresh browser): translated message on /login, no session.
  await page.goto('/api/v1/auth/google/callback?code=mock-0000000000000000&state=whatever');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('form-error')).toHaveText(VI_OAUTH.GOOGLE_AUTH_FAILED);
  await expect(page.getByTestId('user-menu')).toHaveCount(0);
  expect(await hasRefreshCookie(page)).toBe(false);

  // The provider fails (fail-next): the same message, no session, no account.
  await failNextGoogle(request);
  await page.getByTestId('google-button').click();
  await expect(page.getByTestId('form-error')).toHaveText(VI_OAUTH.GOOGLE_AUTH_FAILED);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('user-menu')).toHaveCount(0);
  expect(await hasRefreshCookie(page)).toBe(false);
  // Nothing was written: registering with the mock's default email still succeeds (no account, no identity exists).
  const reg = await request.post('/api/v1/auth/register', { data: { email: 'google.user@gmail.com', password: 'Passw0rdX1', displayName: 'Google User' } });
  expect(reg.status()).toBe(201);

  // returnTo can never leave the site: an absolute URL and a protocol-relative one both end on /.
  await resetApp(request);
  for (const evil of ['https://evil.example', '//evil.example']) {
    await page.context().clearCookies();
    await page.goto(`${GOOGLE_START}?returnTo=${encodeURIComponent(evil)}`);
    await expect(page.getByTestId('user-menu')).toBeVisible();
    sameOrigin(page, baseURL);
    expect(new URL(page.url()).pathname).toBe('/');
  }

  // The start URL counts toward the login rate limit (test limit 5): the 6th hit redirects to /login?error=RATE_LIMITED.
  await resetApp(request);
  await page.context().clearCookies();
  for (let i = 0; i < 5; i++) {
    const r = await request.get(GOOGLE_START, { maxRedirects: 0 });
    expect(r.status()).toBe(302);
    expect(r.headers().location).toContain('/test/oauth/google/authorize');
  }
  const limited = await request.get(GOOGLE_START, { maxRedirects: 0 });
  expect(limited.headers().location).toBe('/login?error=RATE_LIMITED');
  await page.goto(GOOGLE_START);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('form-error')).toHaveText(VI.RATE_LIMITED);
});

test('AC-OAUTH-04 Google-only account: no password login, set password', async ({ page, request }) => {
  const identity = { sub: 'g-only', email: 'only.google@gmail.com', emailVerified: true, name: 'Only Google' };
  const bodies: { url: string; text: Promise<string> }[] = [];
  page.on('response', (r) => {
    if (/\/api\/v1\/(auth\/(login|refresh|set-password)|users\/me)/.test(r.url())) bodies.push({ url: r.url(), text: r.text() });
  });

  // Sign up with Google, log out, then try the password login with that email: the same message as a wrong password.
  await nextGoogleIdentity(request, identity);
  await googleSignIn(page);
  await logoutViaUi(page);
  await page.goto('/login');
  await expect(page.getByTestId('page-login')).toBeVisible();
  await page.getByTestId('field-email').fill(identity.email);
  await page.getByTestId('field-password').fill('Passw0rdX1');
  await page.getByTestId('submit-login').click();
  await expect(page.getByTestId('form-error')).toHaveText(VI.INVALID_CREDENTIALS);
  await expect(page.getByTestId('user-menu')).toHaveCount(0);

  // /account: "Set password" without a current-password field, and the "Signed in with Google" line.
  await nextGoogleIdentity(request, identity);
  await page.getByTestId('google-button').click();
  await expect(page.getByTestId('user-menu')).toBeVisible();
  await page.goto('/account');
  await expect(page.getByTestId('set-password-form')).toBeVisible();
  await expect(page.getByTestId('password-form')).toHaveCount(0);
  await expect(page.getByTestId('field-currentPassword')).toHaveCount(0);
  await expect(page.getByTestId('account-identity-google')).toHaveText(VI_OAUTH.SIGNED_IN_WITH_GOOGLE);

  // API: change-password before a password exists → PASSWORD_NOT_SET.
  const token = ((await (await page.request.post('/api/v1/auth/refresh')).json()) as { data: { accessToken: string } }).data.accessToken;
  const auth = { Authorization: `Bearer ${token}` };
  const notSet = await page.request.post('/api/v1/auth/change-password', { headers: auth, data: { currentPassword: 'Whatever123', newPassword: 'Another1Pass' } });
  expect(notSet.status()).toBe(409);
  expect(((await notSet.json()) as { error: { code: string } }).error.code).toBe('PASSWORD_NOT_SET');

  // Set a valid password in the UI → toast, the form becomes "Change password".
  await page.getByTestId('field-newPassword').fill('Passw0rdX1');
  await page.getByTestId('field-confirmPassword').fill('Passw0rdX1');
  await page.getByTestId('save-set-password').click();
  await expect(appToast(page)).toHaveText(VI_OAUTH.SET_DONE);
  await expect(page.getByTestId('password-form')).toBeVisible();
  await expect(page.getByTestId('field-currentPassword')).toBeVisible();
  await expect(page.getByTestId('set-password-form')).toHaveCount(0);

  // API: a second set-password → PASSWORD_ALREADY_SET.
  const again = await page.request.post('/api/v1/auth/set-password', { headers: auth, data: { newPassword: 'Another1Pass' } });
  expect(again.status()).toBe(409);
  expect(((await again.json()) as { error: { code: string } }).error.code).toBe('PASSWORD_ALREADY_SET');

  // Email + password login now works.
  await logoutViaUi(page);
  await loginViaUi(page, identity.email, 'Passw0rdX1');
  await expect(page.getByTestId('user-display-name')).toHaveText('Only Google');

  // AC-AUTH-09 extended: nothing but the `hasPassword` flag mentions a password; no hash anywhere.
  const seen = new Set<string>();
  for (const b of bodies) {
    const text = (await b.text).replace(/"hasPassword":(true|false)/g, '').toLowerCase();
    expect(text).not.toContain('password');
    expect(text).not.toContain('hash');
    seen.add(new URL(b.url).pathname);
  }
  expect(seen).toContain('/api/v1/users/me');
  expect(seen).toContain('/api/v1/auth/login');
  const setBody = await again.text();
  expect(setBody.toLowerCase()).not.toContain('hash');
});

test('AC-OAUTH-05 provider off hides the button and refuses start', async ({ page, request }) => {
  // On: the button shows (sanity check of the test setup).
  await page.goto('/login');
  await expect(page.getByTestId('google-button')).toBeVisible();

  await setGoogleEnabled(request, false);
  const providers = await request.get('/api/v1/auth/providers');
  expect(await providers.json()).toEqual({ success: true, data: { google: false, email: true } });
  for (const path of ['/login', '/register']) {
    const answered = page.waitForResponse((r) => r.url().endsWith('/api/v1/auth/providers'));
    await page.goto(path);
    await answered;
    await expect(page.getByTestId('auth-form')).toBeVisible();
    await expect(page.getByTestId('google-button')).toHaveCount(0);
  }

  await page.goto(GOOGLE_START);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('form-error')).toHaveText(VI_OAUTH.GOOGLE_NOT_CONFIGURED);
});
