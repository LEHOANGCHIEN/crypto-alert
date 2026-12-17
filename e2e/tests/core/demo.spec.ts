import { expect, test, type Page } from '@playwright/test';
import { openChart } from '../../helpers/chart';
import { ApiUser, errorCode } from '../../helpers/community';
import { resetApp } from '../../helpers/reset';
import { appToast } from '../../helpers/toast';

test.beforeEach(async ({ request }) => resetApp(request));

const REFUSED = 'Tài khoản demo không dùng được chức năng này.';
const DEMO_EMAIL = 'demo@example.com';
const watched = (page: Page) => page.locator('[data-testid^="wlpage-row-"]');

/** Opens a page of the demo session; a full load, so earlier toasts are gone. */
async function open(page: Page, path: string, ready: string): Promise<void> {
  await page.goto(path);
  await expect(page.getByTestId(ready)).toBeVisible();
  await expect(page.getByTestId('demo-banner')).toBeVisible();
}

/** The watchlist, the three alerts and the unread notification of a freshly reset demo account. */
async function expectDemoData(page: Page): Promise<void> {
  await open(page, '/watchlist', 'page-watchlist');
  await expect(watched(page)).toHaveCount(3);
  expect(await watched(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.replace('wlpage-row-', '')))).toEqual(['BTCUSDT', 'ETHUSDT', 'SOLUSDT']);
  await open(page, '/alerts', 'alerts-page');
  await expect(page.getByTestId('alerts-filter-all')).toHaveText('Tất cả (3)');
  await expect(page.getByTestId('alerts-filter-active')).toHaveText('Đang chạy (2)');
  await expect(page.getByTestId('alerts-filter-triggered')).toHaveText('Đã kích hoạt (1)');
  await expect(page.getByTestId('bell-badge')).toHaveText('1');
}

test('AC-OPS-03 public demo account', async ({ page, request }) => {
  // --- DEMO_ACCOUNT off: no button, the endpoint does not exist. ---
  await page.goto('/login');
  await expect(page.getByTestId('page-login')).toBeVisible();
  await expect(page.getByTestId('submit-login')).toBeVisible();
  await expect(page.getByTestId('demo-login')).toHaveCount(0);
  expect(await errorCode(await request.post('/api/v1/auth/demo'), 404)).toBe('NOT_FOUND');

  // Somebody else's mind: something to like and comment on, and a person to follow.
  const author = await ApiUser.create('Minh Anh');
  const mind = await author.ok<{ id: number }>('POST', '/minds', { symbol: 'BTCUSDT', body: 'Hello from a real user' });

  // --- On: one click signs in as the demo account, with its data and the banner. ---
  expect((await request.post('/api/v1/test/demo/enabled', { data: { enabled: true } })).ok()).toBe(true);
  await page.goto('/login');
  await expect(page.getByTestId('page-login')).toBeVisible();
  await expect(page.getByTestId('demo-login')).toHaveText('Dùng tài khoản demo');
  await page.getByTestId('demo-login').click();
  await expect(page.getByTestId('page-home')).toBeVisible();
  await expect(page.getByTestId('demo-banner')).toContainText('đặt lại mỗi ngày lúc 07:00 (giờ Việt Nam)');
  await expect(page.getByTestId('user-display-name')).toHaveText('Demo');

  // A phone shows one short line instead of the full sentence.
  await expect(page.getByTestId('demo-banner-full')).toBeVisible();
  await expect(page.getByTestId('demo-banner-short')).toBeHidden();
  const desktop = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('demo-banner-short')).toHaveText('Tài khoản demo · dữ liệu đặt lại lúc 07:00 mỗi ngày');
  await expect(page.getByTestId('demo-banner-short')).toBeVisible();
  await expect(page.getByTestId('demo-banner-full')).toBeHidden();
  expect((await page.getByTestId('demo-banner').boundingBox())!.height, 'one line').toBeLessThan(36);
  await page.setViewportSize(desktop);
  await expectDemoData(page);

  const demo = await ApiUser.demo();
  expect((await demo.ok<{ email: string; isDemo: boolean }>('GET', '/users/me'))).toMatchObject({ email: DEMO_EMAIL, isDemo: true });

  // --- Every community write and account change: refused with the translated message. ---
  await openChart(page, '/chart/BTCUSDT');
  await expect(page.getByTestId('demo-banner')).toBeVisible(); // the chart shell carries it too
  await expect(page.getByTestId('chart-root')).toHaveAttribute('data-visible-range', /^\d+,\d+$/);
  await page.getByTestId('chart-publish').click();
  await expect(page.getByTestId('page-idea-new')).toBeVisible();
  await page.getByTestId('field-title').fill('Demo idea');
  await page.getByTestId('idea-submit').click();
  await expect(appToast(page)).toHaveText(REFUSED);

  await open(page, '/minds', 'page-minds');
  await page.getByTestId('field-mind').fill('Demo mind');
  await page.getByTestId('chip-mind-coin-button').click();
  await page.getByTestId('chip-mind-coin-search').fill('bitcoin');
  await page.getByTestId('chip-mind-coin-option-BTCUSDT').click();
  await page.getByTestId('submit-mind').click();
  await expect(appToast(page)).toHaveText(REFUSED);

  await open(page, `/minds/${mind.id}`, 'page-mind');
  await page.getByTestId(`field-comment-mind-${mind.id}`).fill('Demo comment');
  await page.getByTestId(`submit-comment-mind-${mind.id}`).click();
  await expect(appToast(page)).toHaveText(REFUSED);
  await open(page, `/minds/${mind.id}`, 'page-mind');
  await page.getByTestId('like-button').click();
  await expect(appToast(page)).toHaveText(REFUSED);

  await open(page, `/u/${author.me.username}`, 'page-profile');
  await page.getByTestId('follow-button').click();
  await expect(appToast(page)).toHaveText(REFUSED);

  await open(page, '/account', 'page-account');
  await page.getByTestId('field-displayName').fill('Another Name');
  await page.getByTestId('save-profile').click();
  await expect(appToast(page)).toHaveText(REFUSED);
  await open(page, '/account', 'page-account');
  await page.getByTestId('field-currentPassword').fill('Demo@123456');
  await page.getByTestId('field-newPassword').fill('NewPassw0rd9');
  await page.getByTestId('field-confirmPassword').last().fill('NewPassw0rd9');
  await page.getByTestId('save-password').click();
  await expect(appToast(page)).toHaveText(REFUSED);

  // There is no screen (and no route) to change the email or delete an account: a request for either stores nothing.
  expect(await errorCode(await demo.send('PATCH', '/users/me', { email: 'taken-over@example.com' }), 403)).toBe('DEMO_READ_ONLY');
  expect(await errorCode(await demo.send('DELETE', '/users/me'), 404)).toBe('NOT_FOUND');

  // Nothing was stored.
  expect(await demo.ok('GET', '/users/me')).toMatchObject({ email: DEMO_EMAIL, displayName: 'Demo', username: 'demo' });
  expect(await demo.ok('GET', `/users/${author.me.username}`)).toMatchObject({ followers: 0, ideas: 0, minds: 1 });
  expect(await demo.ok('GET', `/minds/${mind.id}`)).toMatchObject({ likeCount: 0, commentCount: 0 });
  expect(await demo.ok('GET', '/users/demo')).toMatchObject({ following: 0, ideas: 0, minds: 0 });

  // --- 5 assistant messages and 5 screener descriptions a day; the 6th is refused. ---
  const ask = () => demo.send('POST', '/assistant/messages', { text: 'Giá BTC bao nhiêu?', locale: 'vi' });
  for (let i = 0; i < 5; i++) expect((await ask()).status()).toBe(201);
  expect(await errorCode(await ask(), 429)).toBe('RATE_LIMITED');
  const parse = () => demo.send('POST', '/screener/parse', { text: 'rsi dưới 30', locale: 'vi' });
  for (let i = 0; i < 5; i++) expect((await parse()).status()).toBe(200);
  expect(await errorCode(await parse(), 429)).toBe('RATE_LIMITED');

  // --- A normal user is not restricted. ---
  await author.ok('PUT', `/minds/${mind.id}/like`);
  await author.ok('PATCH', '/users/me', { displayName: 'Minh Anh B' });

  // --- Alerts and watchlist work for the demo; the daily reset restores everything. ---
  await demo.ok('DELETE', '/watchlist/ETHUSDT');
  await demo.ok('PUT', '/watchlist/BNBUSDT');
  await demo.ok('POST', '/alerts', { symbol: 'SOLUSDT', condition: 'ABOVE', targetPrice: 999999 });
  await demo.ok('POST', '/notifications/read-all');
  expect((await demo.ok<{ items: unknown[] }>('GET', '/assistant/conversations')).items.length).toBeGreaterThan(0);
  expect((await request.post('/api/v1/test/demo/reset')).ok()).toBe(true);
  expect((await demo.ok<{ items: unknown[] }>('GET', '/assistant/conversations')).items).toHaveLength(0);
  await expectDemoData(page);

  await Promise.all([demo.close(), author.close()]);
});
