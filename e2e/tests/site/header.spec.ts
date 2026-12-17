import { test, expect, type Page } from '@playwright/test';
import { resetApp } from '../../helpers/reset';
import { expectPopoverMotion } from '../../helpers/nav';
import { loginViaUi } from '../../helpers/auth';
import { expectLangToggle, expectToggleLikeBell } from '../../helpers/lang';

test.beforeEach(async ({ request }) => resetApp(request));

const PRODUCTS = ['/chart/BTCUSDT', '/screener', '/heatmap', '/alerts', '/watchlist', '/notifications'];
const MARKETS = ['/markets/crypto#overview', '/markets/crypto#movers', '/markets/crypto#derivatives', '/markets/crypto#fear-greed'];
const COMMUNITY = ['/ideas/new', '/ideas', '/minds', '/community-rules'];
const NEWS = ['/news', '/news?coin=BTCUSDT', '/news?coin=ETHUSDT'];

const hrefs = (panel: ReturnType<Page['getByTestId']>) => panel.locator('a').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
/** Number of distinct left edges among the panel's links = number of columns. */
const columns = (panel: ReturnType<Page['getByTestId']>) =>
  panel.locator('a').evaluateAll((els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().left))).size);

test('AC-UI-11 header menus, language toggle and account entries', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');

  // Header height 72 px.
  const header = page.getByTestId('site-header');
  await expect(header).toBeVisible();
  expect(Math.round((await header.boundingBox())!.height)).toBe(72);

  // Products: exactly six items in two columns.
  await page.getByTestId('nav-products').click();
  const products = page.getByTestId('nav-products-panel');
  await expect(products).toBeVisible();
  expect(await hrefs(products)).toEqual(PRODUCTS);
  expect(await columns(products)).toBe(2);

  // Markets: exactly four items in one column, all on /markets/crypto.
  await page.getByTestId('nav-markets').click();
  const markets = page.getByTestId('nav-markets-panel');
  await expect(markets).toBeVisible();
  expect(await hrefs(markets)).toEqual(MARKETS);
  expect(await columns(markets)).toBe(1);
  await expect(page.getByTestId('nav-markets-crypto-label')).toHaveText('Tổng quan crypto');
  await expect(page.getByTestId('nav-markets-movers-label')).toHaveText('Tăng / giảm mạnh');
  await expect(page.getByTestId('nav-markets-derivatives-label')).toHaveText('Phái sinh');
  await expect(page.getByTestId('nav-markets-fear-greed-label')).toHaveText('Sợ hãi & Tham lam');

  // Community (7e, hotfix publish entry): exactly four items in one column, "Publish idea" first.
  await page.getByTestId('nav-community').click();
  const community = page.getByTestId('nav-community-panel');
  await expect(community).toBeVisible();
  expect(await hrefs(community)).toEqual(COMMUNITY);
  expect(await columns(community)).toBe(1);

  // News (7d): exactly three items in one column.
  await page.getByTestId('nav-news').click();
  const news = page.getByTestId('nav-news-panel');
  await expect(news).toBeVisible();
  expect(await hrefs(news)).toEqual(NEWS);
  expect(await columns(news)).toBe(1);

  // No href appears in two menus.
  expect(new Set([...PRODUCTS, ...MARKETS, ...COMMUNITY, ...NEWS]).size).toBe(PRODUCTS.length + MARKETS.length + COMMUNITY.length + NEWS.length);
  await page.getByTestId('nav-markets').click();
  await expect(markets).toBeVisible();

  // Markets › Derivatives lands on the section, whose top is inside the viewport.
  await page.getByTestId('nav-markets-derivatives').click();
  await expect(page).toHaveURL(/\/markets\/crypto#derivatives$/);
  await expect
    .poll(async () => {
      const box = await page.locator('#derivatives').boundingBox();
      return box !== null && box.y >= 0 && box.y < 900;
    })
    .toBe(true);

  // One language toggle: Vietnam flag → United Kingdom flag, page in English; no theme toggle in the site header.
  await expectLangToggle(page, 'vi');
  await expect(header.getByTestId('lang-toggle')).toHaveCount(1);
  await page.getByTestId('lang-toggle').click();
  await expectLangToggle(page, 'en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByTestId('search-trigger')).toHaveText('Search (Ctrl+K)');
  await expect(header.getByTestId('theme-toggle')).toHaveCount(0);

  // Guest: a Settings icon button links to /settings.
  await expect(page.getByTestId('nav-settings')).toHaveAttribute('href', '/settings');
  await expect(page.getByTestId('nav-settings')).toHaveAttribute('aria-label', 'Settings');
  await page.getByTestId('lang-toggle').click(); // back to Vietnamese for the logged-in part
  await expectLangToggle(page, 'vi');

  // Logged in: the avatar menu has Settings and a Theme item (Light → Dark → System); no Settings icon button, no theme toggle.
  await loginViaUi(page);
  await expectToggleLikeBell(page);
  await expect(page.getByTestId('nav-settings')).toHaveCount(0);
  await expect(header.getByTestId('theme-toggle')).toHaveCount(0);
  await page.getByTestId('user-menu').click();
  await expect(page.getByTestId('menu-settings')).toHaveAttribute('href', '/settings');
  await expect(page.getByTestId('menu-assistant')).toHaveAttribute('href', '/assistant'); // 7f: avatar-menu item "Trợ lý AI"
  await expect(page.getByTestId('menu-assistant')).toHaveText('Trợ lý AI');
  const theme = page.getByTestId('menu-theme');
  await expect(theme).toBeVisible();
  await expect(theme).toContainText('Tối'); // first visit is dark
  await theme.click();
  await expect(theme).toContainText('Theo hệ thống');
  await theme.click();
  await expect(theme).toContainText('Sáng');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await theme.click();
  await expect(theme).toContainText('Tối');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  // Animations on (7c4 review, ruling 5): the same click paths with the OS motion preference at "no preference",
  // set before any click; each popover really animates (140 ms).
  await page.keyboard.press('Escape');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-reduce-motion', 'false');
  await page.getByTestId('nav-products').click();
  await expectPopoverMotion(page.getByTestId('nav-products-panel'));
  await page.getByTestId('nav-heatmap').click();
  await expect(page).toHaveURL(/\/heatmap$/);
  await expect(page.getByTestId('page-heatmap')).toBeVisible();
  await page.getByTestId('nav-markets').click();
  await expectPopoverMotion(page.getByTestId('nav-markets-panel'));
  await page.getByTestId('nav-markets-movers').click();
  await expect(page).toHaveURL(/\/markets\/crypto#movers$/);
  await expect(page.getByTestId('page-markets')).toBeVisible();
  await page.getByTestId('user-menu').click();
  await expectPopoverMotion(page.getByRole('menu'));
  const animatedTheme = page.getByTestId('menu-theme');
  await expect(animatedTheme).toContainText('Tối');
  await animatedTheme.click();
  await expect(animatedTheme).toContainText('Theo hệ thống');
  await animatedTheme.click();
  await expect(animatedTheme).toContainText('Sáng');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await animatedTheme.click();
  await expect(animatedTheme).toContainText('Tối');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByTestId('menu-settings').click();
  await expect(page).toHaveURL(/\/settings$/);
});
