import { test, expect, type Page, type Response } from '@playwright/test';
import { resetApp } from '../../helpers/reset';
import { setLanguage } from '../../helpers/lang';
import { appToast } from '../../helpers/toast';
import { DEMO, NEW_USER, VI, loginViaUi, logoutViaUi, registerViaUi } from '../../helpers/auth';
import { googleSignIn, nextGoogleIdentity } from '../../helpers/oauth';
import { APP_URL, EN_EMAIL, VI_EMAIL, expireTokens, forgotApi, outbox, resetLimits, setEmailEnabled, tokenOf, waitForOutbox } from '../../helpers/email';

test.beforeEach(async ({ request }) => resetApp(request));

const NEW_PW = 'NewPassw0rd9';
type Me = { id: number; email: string; hasPassword: boolean; emailVerified: boolean; identities: string[] };
const isMe = (r: Response) => r.url().endsWith('/api/v1/users/me') && r.request().method() === 'GET';
const meOf = async (r: Response) => ((await r.json()) as { data: Me }).data;
const isProviders = (r: Response) => r.url().endsWith('/api/v1/auth/providers');

/** Opens a reset link, types a new password and submits. */
async function submitReset(page: Page, link: string, password: string): Promise<void> {
  await page.goto(link);
  await expect(page.getByTestId('page-reset')).toBeVisible();
  await page.getByTestId('field-newPassword').fill(password);
  await page.getByTestId('field-confirmPassword').fill(password);
  await page.getByTestId('reset-submit').click();
}
/** A bearer token for the browser's current session (silent refresh through the shared cookie jar). */
async function accessToken(page: Page): Promise<string> {
  return ((await (await page.request.post('/api/v1/auth/refresh')).json()) as { data: { accessToken: string } }).data.accessToken;
}

test('AC-EMAIL-01 forgot password: reset link, new password, other sessions logged out', async ({ page, browser, baseURL, request }) => {
  await page.goto('/login');
  await expect(page.getByTestId('page-login')).toBeVisible();
  await page.getByTestId('forgot-password-link').click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  // The URL changes before the new page is rendered and the login page has a `field-email` too: wait for the forgot page itself.
  await expect(page.getByTestId('page-forgot')).toBeVisible();
  await page.getByTestId('field-email').fill('Demo@Example.com');
  await page.getByTestId('forgot-submit').click();
  await expect(page.getByTestId('forgot-sent')).toHaveText(VI_EMAIL.SENT);

  const messages = await waitForOutbox(request, 1);
  expect(messages).toHaveLength(1);
  expect(messages[0]).toMatchObject({ to: 'demo@example.com', purpose: 'RESET_PASSWORD', subject: VI_EMAIL.RESET_SUBJECT });
  expect(messages[0].link).toMatch(new RegExp(`^${APP_URL}/reset-password#token=[A-Za-z0-9_-]{43}$`));
  const link = messages[0].link!;
  const token = tokenOf(link);

  // Browser B is logged in as demo before the reset.
  const ctxB = await browser.newContext({ baseURL });
  const pageB = await ctxB.newPage();
  try {
    await loginViaUi(pageB);

    await page.goto(link);
    await expect(page.getByTestId('reset-form')).toBeVisible();
    await expect(page).toHaveURL((url) => url.hash === '' && !url.href.includes(token)); // the token left the address bar at once
    await expect(page.getByTestId('page-reset')).toBeVisible();
    await page.getByTestId('field-newPassword').fill(NEW_PW);
    await page.getByTestId('field-confirmPassword').fill(NEW_PW);
    await page.getByTestId('reset-submit').click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(appToast(page)).toHaveText(VI_EMAIL.RESET_SUCCESS);

    await page.getByTestId('field-email').fill(DEMO.email);
    await page.getByTestId('field-password').fill(DEMO.password);
    await page.getByTestId('submit-login').click();
    await expect(page.getByTestId('form-error')).toHaveText(VI.INVALID_CREDENTIALS); // old password
    await page.getByTestId('field-password').fill(NEW_PW);
    await page.getByTestId('submit-login').click();
    await expect(page.getByTestId('user-display-name')).toHaveText(DEMO.displayName); // new password

    // Browser B's session was ended by the reset: its next authenticated page sends it to /login.
    await pageB.goto('/account');
    await expect(pageB).toHaveURL(/\/login$/);
    await expect(pageB.getByTestId('user-menu')).toHaveCount(0);
  } finally {
    await ctxB.close();
  }
});

test('AC-EMAIL-02 no existence leak, Google-only reset, 60 s window, separate rate-limit bucket', async ({ page, request }) => {
  // Unknown address through the UI: the same generic message as for a known one, and no email.
  await page.goto('/forgot-password');
  await expect(page.getByTestId('page-forgot')).toBeVisible();
  await page.getByTestId('field-email').fill('nobody@example.com');
  await page.getByTestId('forgot-submit').click();
  await expect(page.getByTestId('forgot-sent')).toHaveText(VI_EMAIL.SENT);

  // Same status and byte-identical body for unknown and known addresses.
  const unknown = await forgotApi(request, 'nobody@example.com');
  const known = await forgotApi(request, DEMO.email);
  expect(unknown.status()).toBe(200);
  expect(known.status()).toBe(200);
  expect(await unknown.text()).toBe('{"success":true,"data":null}');
  expect(await known.text()).toBe(await unknown.text());
  let messages = await waitForOutbox(request, 1);
  expect(messages.map((m) => m.to)).toEqual([DEMO.email]); // nothing for the unknown address (it was asked first)

  // A Google-only account gets a reset email too; the same address again within 60 s sends nothing more.
  await nextGoogleIdentity(request, { sub: 'g-only', email: 'only.google@gmail.com', emailVerified: true, name: 'Only Google' });
  await googleSignIn(page);
  await logoutViaUi(page);
  expect((await forgotApi(request, DEMO.email)).status()).toBe(200); // second request, same address, < 60 s
  expect((await forgotApi(request, 'only.google@gmail.com')).status()).toBe(200);
  messages = await waitForOutbox(request, 2);
  expect(messages.map((m) => m.to).sort()).toEqual([DEMO.email, 'only.google@gmail.com']); // exactly one email per address
  const googleLink = messages.find((m) => m.to === 'only.google@gmail.com')!.link!;

  await resetLimits(request);
  const resetDone = page.waitForResponse((r) => r.url().endsWith('/api/v1/auth/reset-password'));
  await submitReset(page, googleLink, NEW_PW);
  expect(await (await resetDone).text()).toBe('{"success":true,"data":null}');
  await expect(page).toHaveURL(/\/login$/);
  const login = await request.post('/api/v1/auth/login', { data: { email: 'only.google@gmail.com', password: NEW_PW } });
  expect(login.status()).toBe(200);
  expect(((await login.json()) as { data: { user: Me } }).data.user).toMatchObject({ hasPassword: true, identities: ['google'] });

  // 5 requests are fine, the 6th is RATE_LIMITED (also in the UI); password login is a separate bucket and still works.
  await resetLimits(request);
  for (let i = 0; i < 5; i++) expect((await forgotApi(request, `nobody${i}@example.com`)).status()).toBe(200);
  await page.goto('/forgot-password');
  await expect(page.getByTestId('page-forgot')).toBeVisible();
  await page.getByTestId('field-email').fill('nobody6@example.com');
  await page.getByTestId('forgot-submit').click();
  await expect(page.getByTestId('forgot-error')).toHaveText(VI.RATE_LIMITED);
  const limited = await forgotApi(request, 'nobody7@example.com');
  expect(limited.status()).toBe(429);
  expect((await request.post('/api/v1/auth/login', { data: { email: DEMO.email, password: DEMO.password } })).status()).toBe(200);

  // No token, hash or passwordHash in the answers of the four endpoints.
  await resetLimits(request);
  const demoToken = ((await (await request.post('/api/v1/auth/login', { data: { email: DEMO.email, password: DEMO.password } })).json()) as { data: { accessToken: string } }).data.accessToken;
  const known2 = tokenOf(googleLink);
  const bodies = [
    await (await forgotApi(request, DEMO.email)).text(),
    await (await request.post('/api/v1/auth/reset-password', { data: { token: known2, newPassword: NEW_PW } })).text(),
    await (await request.post('/api/v1/auth/verify-email', { data: { token: known2 } })).text(),
    await (await request.post('/api/v1/auth/resend-verification', { headers: { Authorization: `Bearer ${demoToken}` } })).text(),
  ];
  for (const b of bodies) {
    expect(b).not.toContain(known2);
    expect(b).not.toMatch(/passwordHash|tokenHash|"token"/);
  }
});

test('AC-EMAIL-03 token rules: used, expired, superseded, wrong purpose, weak password', async ({ page, request }) => {
  const linkAfter = async (count: number) => (await waitForOutbox(request, count))[0].link!;

  // Weak password: inline error, the same link still works afterwards; then the used link is refused.
  await forgotApi(request, DEMO.email);
  const link1 = await linkAfter(1);
  await page.goto(link1);
  await expect(page.getByTestId('page-reset')).toBeVisible();
  await page.getByTestId('field-newPassword').fill('abcdefgh');
  await page.getByTestId('field-confirmPassword').fill('abcdefgh');
  await page.getByTestId('reset-submit').click();
  await expect(page.getByTestId('error-newPassword')).toHaveText(VI_EMAIL.PASSWORD_WEAK);
  await page.getByTestId('field-newPassword').fill(NEW_PW);
  await page.getByTestId('field-confirmPassword').fill(NEW_PW);
  await page.getByTestId('reset-submit').click();
  await expect(page).toHaveURL(/\/login$/);

  await submitReset(page, link1, 'Another1Pass'); // used link
  await expect(page.getByTestId('reset-invalid')).toHaveText(VI_EMAIL.EMAIL_TOKEN_INVALID);
  expect((await request.post('/api/v1/auth/login', { data: { email: DEMO.email, password: NEW_PW } })).status()).toBe(200); // unchanged
  expect((await request.post('/api/v1/auth/login', { data: { email: DEMO.email, password: 'Another1Pass' } })).status()).toBe(401);

  // Expired link.
  await resetLimits(request);
  await forgotApi(request, DEMO.email);
  const link2 = await linkAfter(2);
  await expireTokens(request, DEMO.email);
  await submitReset(page, link2, 'Another2Pass');
  await expect(page.getByTestId('reset-invalid')).toHaveText(VI_EMAIL.EMAIL_TOKEN_INVALID);

  // A second request makes the first link invalid and the second valid.
  await resetLimits(request);
  await forgotApi(request, DEMO.email);
  const link3 = await linkAfter(3);
  await resetLimits(request);
  await forgotApi(request, DEMO.email);
  const link4 = await linkAfter(4);
  expect(link4).not.toBe(link3);
  await submitReset(page, link3, 'Another3Pass');
  await expect(page.getByTestId('reset-invalid')).toHaveText(VI_EMAIL.EMAIL_TOKEN_INVALID);
  await resetLimits(request);
  await submitReset(page, link4, 'Another4Pass');
  await expect(page).toHaveURL(/\/login$/);
  expect((await request.post('/api/v1/auth/login', { data: { email: DEMO.email, password: 'Another4Pass' } })).status()).toBe(200);

  // A verification link pasted as a reset token.
  await resetLimits(request);
  const reg = await request.post('/api/v1/auth/register', { data: { email: NEW_USER.email, password: NEW_USER.password, displayName: NEW_USER.displayName } });
  expect(reg.status()).toBe(201);
  const verifyLink = await linkAfter(5);
  expect(verifyLink).toContain('/verify-email#token=');
  await submitReset(page, `${APP_URL}/reset-password#token=${tokenOf(verifyLink)}`, 'Another5Pass');
  await expect(page.getByTestId('reset-invalid')).toHaveText(VI_EMAIL.EMAIL_TOKEN_INVALID);
});

test('AC-EMAIL-04 register shows the banner, the verification link verifies once', async ({ page, request }) => {
  await page.goto('/register');
  await setLanguage(page, 'en');
  await registerViaUi(page);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId('verify-email-banner')).toHaveText(new RegExp(EN_EMAIL.BANNER));

  const messages = await waitForOutbox(request, 1);
  expect(messages).toHaveLength(1);
  expect(messages[0]).toMatchObject({ to: NEW_USER.email, purpose: 'VERIFY_EMAIL', subject: EN_EMAIL.VERIFY_SUBJECT });
  expect(messages[0].link).toMatch(new RegExp(`^${APP_URL}/verify-email#token=[A-Za-z0-9_-]{43}$`));
  const link = messages[0].link!;
  const token = tokenOf(link);

  await logoutViaUi(page);
  await page.goto(link);
  await expect(page.getByTestId('verify-success')).toHaveText(EN_EMAIL.VERIFIED_PAGE);
  await expect(page).toHaveURL((url) => url.hash === '' && !url.href.includes(token));

  await loginViaUi(page, NEW_USER.email, NEW_USER.password);
  const meRes = await page.request.get('/api/v1/users/me', { headers: { Authorization: `Bearer ${await accessToken(page)}` } });
  expect(((await meRes.json()) as { data: Me }).data.emailVerified).toBe(true);
  await expect(page.getByTestId('verify-email-banner')).toHaveCount(0);
  await page.goto('/account');
  await expect(page.getByTestId('email-verified-status')).toHaveText(EN_EMAIL.VERIFIED);
  await expect(page.getByTestId('email-verified-status')).toHaveAttribute('data-verified', 'true');

  await page.goto(link); // the same link again
  await expect(page.getByTestId('verify-invalid')).toHaveText(EN_EMAIL.TOKEN_INVALID);
});

test('AC-EMAIL-05 resend verification, soft verification, demo is already verified', async ({ page, request }) => {
  await registerViaUi(page);
  await expect(page.getByTestId('verify-email-banner')).toBeVisible();
  const first = (await waitForOutbox(request, 1))[0].link!;

  await page.goto('/account');
  await expect(page.getByTestId('email-verified-status')).toHaveText(VI_EMAIL.UNVERIFIED);
  await page.getByTestId('email-resend').click();
  await expect(appToast(page)).toHaveText(VI_EMAIL.RESENT);
  const second = (await waitForOutbox(request, 2))[0].link!;
  expect(second).not.toBe(first);
  expect(await outbox(request)).toHaveLength(2);

  // The previous link no longer works, the new one does; a second press within 60 s is refused.
  await page.goto(first);
  await expect(page.getByTestId('verify-invalid')).toHaveText(VI_EMAIL.EMAIL_TOKEN_INVALID);
  await page.goto('/account');
  await expect(page.getByTestId('page-account')).toBeVisible();
  await page.getByTestId('email-resend').click();
  await expect(appToast(page)).toHaveText(VI.RATE_LIMITED);

  // Soft verification: nothing is locked for an unverified user.
  const token = await accessToken(page);
  const auth = { Authorization: `Bearer ${token}` };
  expect((await page.request.put('/api/v1/watchlist/BTCUSDT', { headers: auth })).status()).toBe(200);
  expect((await page.request.post('/api/v1/alerts', { headers: auth, data: { symbol: 'BTCUSDT', condition: 'ABOVE', targetPrice: 9_000_000 } })).status()).toBe(201);

  // The demo account is verified: no banner, no resend button, API says so.
  await logoutViaUi(page);
  await loginViaUi(page);
  await expect(page.getByTestId('verify-email-banner')).toHaveCount(0);
  await page.goto('/account');
  await expect(page.getByTestId('email-verified-status')).toHaveAttribute('data-verified', 'true');
  await expect(page.getByTestId('email-resend')).toHaveCount(0);
  const demo = await accessToken(page);
  const again = await page.request.post('/api/v1/auth/resend-verification', { headers: { Authorization: `Bearer ${demo}` } });
  expect(again.status()).toBe(409);
  expect(((await again.json()) as { error: { code: string } }).error.code).toBe('EMAIL_ALREADY_VERIFIED');
});

test('AC-EMAIL-06 provider off hides the forgot link and the banner and refuses forgot-password', async ({ page, request }) => {
  await setEmailEnabled(request, false);
  const providers = await request.get('/api/v1/auth/providers');
  expect(((await providers.json()) as { data: { email: boolean } }).data.email).toBe(false);

  const answered = page.waitForResponse(isProviders);
  await page.goto('/login');
  await answered;
  await expect(page.getByTestId('forgot-password-link')).toHaveCount(0);

  await page.goto('/forgot-password');
  await expect(page.getByTestId('forgot-unavailable')).toHaveText(VI_EMAIL.EMAIL_UNAVAILABLE);
  await expect(page.getByTestId('forgot-form')).toHaveCount(0);

  await registerViaUi(page);
  await expect(page.getByTestId('user-menu')).toBeVisible();
  await expect(page.getByTestId('verify-email-banner')).toHaveCount(0);
  expect(await outbox(request)).toEqual([]);

  const res = await forgotApi(request, DEMO.email);
  expect(res.status()).toBe(503);
  expect(((await res.json()) as { error: { code: string } }).error.code).toBe('EMAIL_UNAVAILABLE');
});

test('AC-EMAIL-07 Google link on an unverified account clears the password and sessions', async ({ page, browser, baseURL, request }) => {
  const victim = { email: 'victim@gmail.com', displayName: 'Victim', password: 'Passw0rdX1' };
  const ctxB = await browser.newContext({ baseURL });
  const pageB = await ctxB.newPage();
  try {
    await registerViaUi(pageB, victim); // unverified, password session kept in browser B
    await expect(pageB.getByTestId('user-menu')).toBeVisible();

    await nextGoogleIdentity(request, { sub: 'g-victim', email: victim.email, emailVerified: true });
    const me = page.waitForResponse(isMe);
    await page.goto('/login');
    await expect(page.getByTestId('page-login')).toBeVisible();
    await page.getByTestId('google-button').click();
    await expect(page.getByTestId('user-menu')).toBeVisible();
    expect(await meOf(await me)).toMatchObject({ email: victim.email, hasPassword: false, emailVerified: true, identities: ['google'] });

    const old = await request.post('/api/v1/auth/login', { data: { email: victim.email, password: victim.password } });
    expect(old.status()).toBe(401);
    expect(((await old.json()) as { error: { code: string } }).error.code).toBe('INVALID_CREDENTIALS');

    await pageB.goto('/account'); // the earlier password session is logged out at its next authenticated page
    await expect(pageB).toHaveURL(/\/login$/);
    await expect(pageB.getByTestId('user-menu')).toHaveCount(0);
  } finally {
    await ctxB.close();
  }

  // A brand-new Google user is verified, no banner.
  await logoutViaUi(page);
  await nextGoogleIdentity(request, { sub: 'g-new', email: 'brand.new@gmail.com', emailVerified: true, name: 'Brand New' });
  const me2 = page.waitForResponse(isMe);
  await page.goto('/login');
  await expect(page.getByTestId('page-login')).toBeVisible();
  await page.getByTestId('google-button').click();
  await expect(page.getByTestId('user-menu')).toBeVisible();
  expect(await meOf(await me2)).toMatchObject({ emailVerified: true, hasPassword: false });
  await expect(page.getByTestId('verify-email-banner')).toHaveCount(0);
});
