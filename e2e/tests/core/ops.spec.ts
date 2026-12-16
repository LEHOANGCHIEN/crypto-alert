import { test, expect } from '@playwright/test';
import { loginViaUi } from '../../helpers/auth';
import { resetApp } from '../../helpers/reset';

test.beforeEach(async ({ request }) => resetApp(request));

test('AC-OPS-01 health reports db and market data', async ({ request }) => {
  const res = await request.get('/api/v1/health');
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.success).toBe(true);
  expect(body.data.db).toBe('up');
  expect(['binance', 'mock']).toContain(body.data.marketData.provider);
  expect(body.data.marketData.connected).toBe(true);
  expect(Date.now() - Date.parse(body.data.marketData.lastMessageAt)).toBeLessThan(60_000);
});

test('AC-OPS-02 seeded demo account', async ({ page }) => {
  await loginViaUi(page); // demo@example.com / Demo@123456, on the freshly seeded database
  await expect(page.getByTestId('bell-badge')).toHaveText('1');

  await page.goto('/watchlist');
  await expect(page.getByTestId('page-watchlist')).toBeVisible();
  const watched = page.locator('[data-testid^="wlpage-row-"]');
  await expect(watched).toHaveCount(3);
  expect(await watched.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.replace('wlpage-row-', '')))).toEqual(['BTCUSDT', 'ETHUSDT', 'SOLUSDT']);

  await page.goto('/alerts');
  await expect(page.getByTestId('alerts-page')).toBeVisible();
  await expect(page.getByTestId('alerts-filter-active')).toHaveText('Đang chạy (2)');
  await expect(page.getByTestId('alerts-filter-triggered')).toHaveText('Đã kích hoạt (1)');
});
