import { test, expect } from '@playwright/test';
import { DEMO } from '../../helpers/auth';
import { left, pushTick } from '../../helpers/market';
import { api, vi, waitLive, type Ticker } from '../../helpers/markets';
import { resetApp } from '../../helpers/reset';
import { clickStar, panelSymbols } from '../../helpers/watchlist';

test.beforeEach(async ({ request }) => resetApp(request));

test('AC-WL-08 watchlist page lists the pairs live and removes them with the star', async ({ page, request }) => {
  const tickers = await api<Ticker[]>(request, '/market/tickers');
  const symbols = await api<{ symbol: string; pricePrecision: number }[]>(request, '/market/symbols');
  const tk = (s: string) => tickers.find((t) => t.symbol === s)!;
  const precision = (s: string) => symbols.find((x) => x.symbol === s)!.pricePrecision;

  // A guest opening /watchlist lands on /login and returns to /watchlist after login.
  await page.goto('/watchlist');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('page-login')).toBeVisible();
  await page.getByTestId('field-email').fill(DEMO.email);
  await page.getByTestId('field-password').fill(DEMO.password);
  await page.getByTestId('submit-login').click();
  await expect(page).toHaveURL(/\/watchlist$/);
  await expect(page.getByTestId('page-watchlist')).toBeVisible();

  // The demo user follows BTCUSDT, ETHUSDT and SOLUSDT (seed), in this order: no empty state.
  await expect(page.locator('[data-testid^="wlpage-row-"]')).toHaveCount(3);
  expect(await page.locator('[data-testid^="wlpage-row-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.replace('wlpage-row-', '')))).toEqual(['BTCUSDT', 'ETHUSDT', 'SOLUSDT']);
  await expect(page.getByTestId('wlpage-empty')).toHaveCount(0);
  for (const s of ['BTCUSDT', 'ETHUSDT', 'SOLUSDT']) {
    await expect(page.getByTestId(`wlpage-link-${s}`)).toHaveAttribute('href', `/symbols/${s}`);
    await expect(page.getByTestId(`wlpage-price-${s}`)).toHaveText(vi.price(tk(s).lastPrice, precision(s)));
    await expect(page.getByTestId(`wlpage-change-${s}`)).toHaveText(vi.percent(tk(s).priceChangePercent));
    await expect(page.getByTestId(`wlpage-volume-${s}`)).toHaveText(vi.usd(tk(s).quoteVolume));
  }
  await expect(page.getByTestId('wlpage-link-ETHUSDT')).toContainText('ETH');
  await expect(page.getByTestId('wlpage-link-ETHUSDT')).toContainText('/USDT');

  // A mock tick on one pair updates its row within 2 s.
  await waitLive(page, 'page-watchlist');
  const price = tk('ETHUSDT').lastPrice * 1.05;
  const deadline = Date.now() + 2000;
  await pushTick(request, 'ETHUSDT', price);
  await expect(page.getByTestId('wlpage-price-ETHUSDT')).toHaveText(vi.price(price, precision('ETHUSDT')), { timeout: left(deadline) });

  // The star removes the pair: gone from the page and from the chart watchlist panel.
  await clickStar(page, 'wlpage-star-ETHUSDT', 'DELETE');
  await expect(page.getByTestId('wlpage-row-ETHUSDT')).toHaveCount(0);
  await expect(page.locator('[data-testid^="wlpage-row-"]')).toHaveCount(2);
  await page.goto('/chart/BTCUSDT');
  await expect(page.getByTestId('watchlist-row-BTCUSDT')).toBeVisible();
  expect(await panelSymbols(page)).toEqual(['BTCUSDT', 'SOLUSDT']);

  // Removing the last pairs shows the empty state with a link to the markets page.
  await page.goto('/watchlist');
  await expect(page.getByTestId('page-watchlist')).toBeVisible();
  await clickStar(page, 'wlpage-star-BTCUSDT', 'DELETE');
  await clickStar(page, 'wlpage-star-SOLUSDT', 'DELETE');
  await expect(page.getByTestId('wlpage-empty')).toBeVisible();
  await expect(page.getByTestId('wlpage-empty-link')).toHaveAttribute('href', '/markets/crypto');
  await page.getByTestId('wlpage-empty-link').click();
  await expect(page).toHaveURL(/\/markets\/crypto$/);
});
