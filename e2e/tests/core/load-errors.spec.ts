import { expect, test } from '@playwright/test';
import { loginViaUi } from '../../helpers/auth';
import { resetApp } from '../../helpers/reset';

test.beforeEach(async ({ request }) => resetApp(request));

// Phase 8 UX pass (no AC of its own): a failed load must never read as "you have nothing" or "not found".
test('a failed load shows an error with a retry, not an empty list', async ({ page }) => {
  await loginViaUi(page);
  const failing = ['**/api/v1/alerts*', '**/api/v1/notifications*', '**/api/v1/watchlist', '**/api/v1/market/symbols*'];
  const fail = (url: string) => page.route(url, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ success: false, error: { code: 'INTERNAL_ERROR' } }) }));

  for (const [path, url, empty] of [
    ['/alerts', failing[0], 'alerts-page-empty'],
    ['/notifications', failing[1], 'notifications-page-empty'],
    ['/watchlist', failing[2], 'wlpage-empty'],
    ['/symbols/BTCUSDT', failing[3], 'coin-not-found'],
  ]) {
    await fail(url);
    await page.goto(path);
    await expect(page.getByTestId('load-error'), path).toContainText('Máy chủ gặp lỗi, vui lòng thử lại sau.');
    await expect(page.getByTestId(empty), path).toHaveCount(0);
    // A count nobody knows is not shown as 0.
    if (path === '/alerts') await expect(page.getByTestId('alerts-filter-all')).toHaveText('Tất cả');
    if (path === '/notifications') await expect(page.getByTestId('notifications-filter-all')).toHaveText('Tất cả');
    await page.unroute(url);
    await page.getByTestId('load-error').getByRole('button', { name: 'Thử lại' }).click();
    await expect(page.getByTestId('load-error'), path).toHaveCount(0);
  }
});
