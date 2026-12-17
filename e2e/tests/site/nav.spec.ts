import { test, expect, type Page } from '@playwright/test';
import { resetApp } from '../../helpers/reset';
import { expectPopoverMotion } from '../../helpers/nav';
import { DEMO } from '../../helpers/auth';
import { expectNoSiteOverflow } from '../../helpers/overflow';

test.beforeEach(async ({ request }) => resetApp(request));

/** Opens the "Products" mega-menu on a desktop site page and returns its panel. */
async function openProducts(page: Page) {
  await page.getByTestId('nav-products').click();
  const panel = page.getByTestId('nav-products-panel');
  await expect(panel).toBeVisible();
  return panel;
}

test('AC-UI-09 site header and mega-menu', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  // Site header (72 px): logo → `/`, search button, Products menu, one language toggle, Settings icon, Login/Register (no theme toggle).
  await page.goto('/');
  const header = page.getByTestId('site-header');
  await expect(header).toBeVisible();
  expect(Math.round((await header.boundingBox())!.height)).toBe(72);
  await expect(page.getByTestId('logo')).toHaveAttribute('href', '/');
  await expect(page.getByTestId('search-trigger')).toHaveText('Tìm kiếm (Ctrl+K)');
  await expect(page.getByTestId('lang-toggle')).toBeVisible();
  await expect(page.getByTestId('theme-toggle')).toHaveCount(0);
  await expect(page.getByTestId('nav-settings')).toHaveAttribute('href', '/settings');
  await expect(header.getByRole('link', { name: 'Đăng nhập' })).toBeVisible();
  // Since 7f: a "Trợ lý AI" button, sparkle icon + text from 1280 px, icon only below (AC-ASST-01 covers what it opens).
  const assistantButton = header.getByTestId('assistant-button');
  await expect(assistantButton).toHaveText('Trợ lý AI');
  await expect(assistantButton.getByText('Trợ lý AI')).toBeVisible();
  await page.setViewportSize({ width: 1100, height: 900 });
  await expect(assistantButton).toBeVisible();
  await expect(assistantButton.getByText('Trợ lý AI')).toBeHidden();
  await expect(assistantButton).toHaveAttribute('aria-label', 'Trợ lý AI');
  await page.setViewportSize({ width: 1440, height: 900 });

  // Guest header on a phone (390×844): Login and Register stay visible and nothing overflows (site-shell included).
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(header.getByRole('link', { name: 'Đăng nhập' })).toBeVisible();
  await expect(header.getByRole('link', { name: 'Đăng ký' })).toBeVisible();
  await expectNoSiteOverflow(page, 'guest header at 390');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');

  // Mega-menu: only pages that exist; each item with icon + label + one-line description; Esc closes.
  const products = page.getByTestId('nav-products');
  await expect(products).not.toHaveAttribute('aria-current', 'page'); // home is not inside this section
  const panel = await openProducts(page);
  await expect(page.getByTestId('nav-chart-label')).toHaveText('Siêu biểu đồ');
  await expect(page.getByTestId('nav-watchlist-label')).toHaveText('Danh sách theo dõi');
  await expect(page.getByTestId('nav-alerts-label')).toHaveText('Cảnh báo giá');
  await expect(page.getByTestId('nav-notifications-label')).toHaveText('Thông báo');
  // 7b: Products also lists Screener and Heatmap (4 → 6 items).
  await expect(page.getByTestId('nav-screener-label')).toHaveText('Bộ lọc coin');
  await expect(page.getByTestId('nav-heatmap-label')).toHaveText('Bản đồ nhiệt');
  await expect(page.getByTestId('nav-screener')).toHaveAttribute('href', '/screener');
  await expect(page.getByTestId('nav-heatmap')).toHaveAttribute('href', '/heatmap');
  await expect(panel.locator('a')).toHaveCount(6);
  await expect(panel.locator('a svg')).toHaveCount(6);
  await expect(page.getByTestId('nav-chart')).toContainText('Biểu đồ nến toàn màn hình');
  await expect(page.getByTestId('nav-chart')).toHaveAttribute('href', '/chart/BTCUSDT');
  await expect(page.getByTestId('nav-watchlist')).toHaveAttribute('href', '/watchlist');
  await expect(page.getByTestId('nav-alerts')).toHaveAttribute('href', '/alerts');
  await expect(page.getByTestId('nav-notifications')).toHaveAttribute('href', '/notifications');
  // 7b: the Markets menu lists Crypto overview, Screener and Heatmap.
  await page.keyboard.press('Escape');
  await page.getByTestId('nav-markets').click();
  const markets = page.getByTestId('nav-markets-panel');
  await expect(markets.locator('a')).toHaveCount(4);
  await expect(page.getByTestId('nav-markets-crypto-label')).toHaveText('Tổng quan crypto');
  await expect(page.getByTestId('nav-markets-crypto')).toHaveAttribute('href', '/markets/crypto#overview');
  await page.keyboard.press('Escape');
  // 7e + hotfix: the Community menu lists publish idea, ideas, minds and the rules; each item with icon + label + description.
  await expect(page.getByTestId('nav-community')).toHaveText('Cộng đồng');
  await page.getByTestId('nav-community').click();
  const communityPanel = page.getByTestId('nav-community-panel');
  await expect(communityPanel.locator('a')).toHaveCount(4);
  await expect(communityPanel.locator('a svg')).toHaveCount(4);
  for (const [id, label, href] of [['publish', 'Đăng ý tưởng', '/ideas/new'], ['ideas', 'Ý tưởng', '/ideas'], ['minds', 'Minds', '/minds'], ['rules', 'Quy tắc cộng đồng', '/community-rules']]) {
    await expect(page.getByTestId(`nav-community-${id}-label`)).toHaveText(label);
    await expect(page.getByTestId(`nav-community-${id}`)).toHaveAttribute('href', href);
  }
  await expect(page.getByTestId('nav-community-ideas')).toContainText('Góc nhìn thị trường kèm biểu đồ');
  await expect(page.getByTestId('nav-community-publish')).toContainText('Chụp biểu đồ và chia sẻ nhận định');
  await expect(communityPanel.locator('a').first()).toHaveAttribute('href', '/ideas/new');
  await page.keyboard.press('Escape');
  // 7d: the News menu lists the news page, plain and for Bitcoin / Ethereum; each item with icon + label + description.
  await expect(page.getByTestId('nav-news')).toHaveText('Tin tức');
  await page.getByTestId('nav-news').click();
  const newsPanel = page.getByTestId('nav-news-panel');
  await expect(newsPanel.locator('a')).toHaveCount(3);
  await expect(newsPanel.locator('a svg')).toHaveCount(3);
  for (const [id, label, href] of [['latest', 'Tin mới nhất', '/news'], ['bitcoin', 'Tin Bitcoin', '/news?coin=BTCUSDT'], ['ethereum', 'Tin Ethereum', '/news?coin=ETHUSDT']]) {
    await expect(page.getByTestId(`nav-news-${id}-label`)).toHaveText(label);
    await expect(page.getByTestId(`nav-news-${id}`)).toHaveAttribute('href', href);
  }
  await expect(page.getByTestId('nav-news-latest')).toContainText('Mọi tin, mới nhất trước');
  await page.keyboard.press('Escape');
  await expect(newsPanel).toBeHidden();
  await expect(panel).toBeHidden();
  // Keyboard reachable: focus the trigger, Enter opens the panel with focusable links.
  await products.focus();
  await page.keyboard.press('Enter');
  await expect(panel).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('nav-chart')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  // Hover opens it as well.
  await page.getByTestId('search-trigger').hover();
  await products.hover();
  await expect(panel).toBeVisible();

  // Last opened symbol: Supercharts follows it. Chart page → click ETHUSDT → back home via the logo.
  await page.goto('/chart/BTCUSDT');
  await expect(page.getByTestId('chart-root')).toHaveAttribute('data-candle-count', '1000');
  await page.getByTestId('market-row-ETHUSDT').click();
  await expect(page).toHaveURL(/\/chart\/ETHUSDT/);
  await page.getByTestId('logo').click();
  await expect(page).toHaveURL(/:\/\/[^/]+\/$/);
  await expect(page.getByTestId('page-home')).toBeVisible();
  await openProducts(page);
  await expect(page.getByTestId('nav-chart')).toHaveAttribute('href', '/chart/ETHUSDT');

  // An unknown pair is not remembered.
  await page.goto('/chart/FAKEUSDT');
  await expect(page.getByTestId('chart-not-found')).toBeVisible();
  await page.getByTestId('logo').click();
  await expect(page.getByTestId('page-home')).toBeVisible();
  await openProducts(page);
  await expect(page.getByTestId('nav-chart')).toHaveAttribute('href', '/chart/ETHUSDT');

  // The memory survives a reload (localStorage).
  await page.reload();
  await expect(page.getByTestId('page-home')).toBeVisible();
  await openProducts(page);
  await expect(page.getByTestId('nav-chart')).toHaveAttribute('href', '/chart/ETHUSDT');

  // Guest: Notifications goes to /login; Alerts goes to /login and comes back after login (return-to).
  await page.getByTestId('nav-notifications').click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goBack();
  await expect(page.getByTestId('page-home')).toBeVisible();
  await openProducts(page);
  await page.getByTestId('nav-alerts').click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('page-login')).toBeVisible();
  await page.getByTestId('field-email').fill(DEMO.email);
  await page.getByTestId('field-password').fill(DEMO.password);
  await page.getByTestId('submit-login').click();
  await expect(page).toHaveURL(/\/alerts$/);
  await expect(page.getByTestId('alerts-page')).toBeVisible();
  // Logged in: the header shows the notification bell and the user menu (instead of Login/Register).
  await expect(page.getByTestId('site-header').getByTestId('bell')).toBeVisible();
  await expect(page.getByTestId('site-header').getByTestId('user-menu')).toBeVisible();

  // The menu of the current section and the current item carry aria-current="page".
  await expect(page.getByTestId('nav-products')).toHaveAttribute('aria-current', 'page');
  await openProducts(page);
  await expect(page.getByTestId('nav-alerts')).toHaveAttribute('aria-current', 'page');
  for (const id of ['chart', 'watchlist', 'notifications']) {
    await expect(page.getByTestId(`nav-${id}`)).not.toHaveAttribute('aria-current', 'page');
  }
  await page.getByTestId('nav-notifications').click();
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(page.getByTestId('notifications-page')).toBeVisible();
  await openProducts(page);
  await expect(page.getByTestId('nav-notifications')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('nav-alerts')).not.toHaveAttribute('aria-current', 'page');

  // 7d: inside the News section the News menu and the matching item are current.
  await page.goto('/news?coin=BTCUSDT');
  await expect(page.getByTestId('page-news')).toBeVisible();
  await expect(page.getByTestId('nav-news')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('nav-products')).not.toHaveAttribute('aria-current', 'page');
  await page.getByTestId('nav-news').click();
  await expect(page.getByTestId('nav-news-bitcoin')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('nav-news-latest')).not.toHaveAttribute('aria-current', 'page');
  await page.keyboard.press('Escape');
  await openProducts(page);

  await page.getByTestId('nav-chart').click();
  await expect(page).toHaveURL(/\/chart\/ETHUSDT$/);
  await expect(page.getByTestId('site-header')).toHaveCount(0); // the chart page uses the chart shell
  await expect(page.getByTestId('assistant-button')).toBeVisible(); // 7f: also in the chart header

  // Below 1024 px the menus move into a menu button (drawer).
  await page.goto('/screener');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('nav-main')).toHaveCount(0);
  await expect(page.getByTestId('nav-menu-button')).toBeVisible();
  await page.getByTestId('nav-menu-button').click();
  await expect(page.getByTestId('nav-main')).toBeVisible();
  await expect(page.getByTestId('nav-screener')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('nav-settings-drawer')).toHaveAttribute('href', '/settings');
  await expect(page.getByTestId('nav-assistant')).toHaveAttribute('href', '/assistant'); // 7f: drawer item "Trợ lý AI"
  await page.getByTestId('nav-alerts').click();
  await expect(page).toHaveURL(/\/alerts$/);
  await expect(page.getByTestId('nav-main')).toHaveCount(0);
  await expectNoSiteOverflow(page, '/alerts at 390');

  // Animations on (7c4 review, ruling 5): the same click paths with the OS motion preference at "no preference",
  // set before any click; the popover really animates (140 ms), and nothing else changes.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-reduce-motion', 'false');
  const animated = await openProducts(page);
  await expectPopoverMotion(animated);
  await page.getByTestId('nav-screener').click();
  await expect(page).toHaveURL(/\/screener$/);
  await expect(page.getByTestId('page-screener')).toBeVisible();
  await page.getByTestId('nav-markets').click();
  await expectPopoverMotion(page.getByTestId('nav-markets-panel'));
  await page.getByTestId('nav-markets-derivatives').click();
  await expect(page).toHaveURL(/\/markets\/crypto#derivatives$/);
  await expect(page.getByTestId('page-markets')).toBeVisible();
  await expect
    .poll(async () => {
      const box = await page.locator('#derivatives').boundingBox();
      return box !== null && box.y >= 0 && box.y < 900;
    })
    .toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId('nav-menu-button').click();
  await expect(page.getByTestId('nav-main')).toBeVisible();
  await page.getByTestId('nav-alerts').click();
  await expect(page).toHaveURL(/\/alerts$/);
  await expect(page.getByTestId('nav-main')).toHaveCount(0);
});
