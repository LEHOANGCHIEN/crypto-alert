import { test, expect, type Page } from '@playwright/test';
import { expectHeroContentOnTop } from '../../helpers/hero';
import { resetApp } from '../../helpers/reset';
import { loginViaUi, NEW_USER, registerViaUi } from '../../helpers/auth';
import { expectNoSiteOverflow } from '../../helpers/overflow';
import { settingsSaved } from '../../helpers/theme';
import { api, type Ticker } from '../../helpers/markets';

test.beforeEach(async ({ request }) => resetApp(request));

const SETTINGS_KEY = 'crypto-alert.settings.v1';
const fontPx = (page: Page, sel: string) => page.locator(sel).first().evaluate((e) => getComputedStyle(e).fontSize);
const rootPx = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).fontSize);

/** Number with fixed separators, built independently of the app: `1,234.56` (dot) or `1.234,56` (comma). */
const sep = (v: number, d: number, kind: 'dot' | 'comma') => new Intl.NumberFormat(kind === 'dot' ? 'en-US' : 'de-DE', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: true }).format(v);

test('AC-SET-01 settings page: sections, immediate apply, guest persistence, account saving', async ({ page, browser, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/settings');
  await expect(page.getByTestId('page-settings')).toBeVisible();
  await expect(page.locator('h1')).toHaveText('Cài đặt');
  for (const s of ['display', 'region', 'chart']) await expect(page.getByTestId(`settings-section-${s}`)).toBeVisible();
  await expect(page.getByTestId('settings-nav-account')).toHaveAttribute('href', '/account');
  await expect(page.getByTestId('settings-saved-note')).toContainText('lưu ngay');

  // Every control applies immediately, without a page load.
  let loads = 0;
  page.on('load', () => loads++);
  await page.getByTestId('settings-font-lg').click();
  await expect(page.locator('html')).toHaveAttribute('data-font-size', 'lg');
  await page.getByTestId('settings-theme-light').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByTestId('settings-reduce-motion').click();
  await expect(page.locator('html')).toHaveAttribute('data-reduce-motion', 'true');
  await page.getByTestId('settings-language').selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('h1')).toHaveText('Settings');
  await page.getByTestId('settings-timezone').selectOption('UTC');
  await page.getByTestId('settings-number-dot_decimal').click();
  await page.getByTestId('settings-timeframe-4h').click();
  expect(loads).toBe(0);

  // Guest: reload keeps every value (browser storage).
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-font-size', 'lg');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByTestId('settings-reduce-motion')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('settings-timezone')).toHaveValue('UTC');
  await expect(page.getByTestId('settings-number-dot_decimal')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('settings-timeframe-4h')).toHaveAttribute('aria-checked', 'true');
  expect(JSON.parse((await page.evaluate((k) => localStorage.getItem(k), SETTINGS_KEY))!)).toMatchObject({ fontSize: 'lg', reduceMotion: true, numberFormat: 'dot_decimal', defaultInterval: '4h', timezone: 'UTC' });

  // The account values override the guest values after login (demo user has the defaults).
  await loginViaUi(page);
  await page.goto('/settings');
  await expect(page.locator('html')).toHaveAttribute('data-font-size', 'md');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
  await expect(page.getByTestId('settings-reduce-motion')).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByTestId('settings-timezone')).toHaveValue('Asia/Ho_Chi_Minh');
  await expect(page.getByTestId('settings-timeframe-1h')).toHaveAttribute('aria-checked', 'true');

  // User: each change is saved to the account (network check) …
  const body = async (act: () => Promise<unknown>) => {
    const saved = settingsSaved(page);
    await act();
    const res = await saved;
    expect(res.ok()).toBe(true);
    return res.request().postDataJSON() as Record<string, unknown>;
  };
  expect(await body(() => page.getByTestId('settings-font-xl').click())).toEqual({ fontSize: 'xl' });
  expect(await body(() => page.getByTestId('settings-reduce-motion').click())).toEqual({ reduceMotion: true });
  expect(await body(() => page.getByTestId('settings-theme-light').click())).toEqual({ theme: 'light' });
  expect(await body(() => page.getByTestId('settings-number-dot_decimal').click())).toEqual({ numberFormat: 'dot_decimal' });
  expect(await body(() => page.getByTestId('settings-timeframe-15m').click())).toEqual({ defaultInterval: '15m' });
  expect(await body(() => page.getByTestId('settings-timezone').selectOption('UTC'))).toEqual({ timezone: 'UTC' });

  // … and a new browser context after login shows them.
  const other = await browser.newContext({ baseURL });
  try {
    const p2 = await other.newPage();
    await loginViaUi(p2);
    await expect(p2.locator('html')).toHaveAttribute('data-font-size', 'xl');
    await expect(p2.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(p2.locator('html')).toHaveAttribute('data-reduce-motion', 'true');
    await p2.goto('/settings');
    await expect(p2.getByTestId('settings-timezone')).toHaveValue('UTC');
    await expect(p2.getByTestId('settings-number-dot_decimal')).toHaveAttribute('aria-checked', 'true');
    await expect(p2.getByTestId('settings-timeframe-15m')).toHaveAttribute('aria-checked', 'true');
  } finally {
    await other.close();
  }

  // Registering keeps the guest's values: they become the new account's settings (7c4 review, ruling 8).
  const guestCtx = await browser.newContext({ baseURL });
  try {
    const g = await guestCtx.newPage();
    await g.goto('/settings');
    await expect(g.getByTestId('page-settings')).toBeVisible();
    await g.getByTestId('settings-font-lg').click();
    await g.getByTestId('settings-reduce-motion').click();
    await g.getByTestId('settings-number-dot_decimal').click(); // 1,234.56
    await g.getByTestId('settings-timeframe-4h').click();
    await g.getByTestId('settings-timezone').selectOption('UTC');
    await expect(g.locator('html')).toHaveAttribute('data-font-size', 'lg');
    await expect(g.locator('html')).toHaveAttribute('data-reduce-motion', 'true');
    await expect(g.getByTestId('settings-timeframe-4h')).toHaveAttribute('aria-checked', 'true');

    const registerSent = g.waitForRequest((r) => r.url().endsWith('/api/v1/auth/register') && r.method() === 'POST');
    const saved = settingsSaved(g);
    await registerViaUi(g);
    expect((await registerSent).postDataJSON()).toMatchObject({ timezone: 'UTC' });
    const res = await saved;
    expect(res.ok()).toBe(true);
    expect(res.request().postDataJSON()).toEqual({ fontSize: 'lg', reduceMotion: true, numberFormat: 'dot_decimal', defaultInterval: '4h' });
    await expect(g.getByTestId('user-menu')).toBeVisible();
    await expect(g.locator('html')).toHaveAttribute('data-font-size', 'lg'); // not reset to the defaults
    await expect(g.locator('html')).toHaveAttribute('data-reduce-motion', 'true');
  } finally {
    await guestCtx.close();
  }
  const fresh = await browser.newContext({ baseURL });
  try {
    const p3 = await fresh.newPage();
    await loginViaUi(p3, NEW_USER.email, NEW_USER.password);
    await expect(p3.locator('html')).toHaveAttribute('data-font-size', 'lg');
    await expect(p3.locator('html')).toHaveAttribute('data-reduce-motion', 'true');
    await p3.goto('/settings');
    await expect(p3.getByTestId('settings-timezone')).toHaveValue('UTC');
    await expect(p3.getByTestId('settings-number-dot_decimal')).toHaveAttribute('aria-checked', 'true');
    await expect(p3.getByTestId('settings-timeframe-4h')).toHaveAttribute('aria-checked', 'true');
    await expect(p3.getByTestId('settings-font-lg')).toHaveAttribute('aria-checked', 'true');
  } finally {
    await fresh.close();
  }
});

test('AC-SET-02 font size scales the text and never overflows', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/markets/crypto');
  await expect(page.getByTestId('page-markets')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-font-size', 'md');
  expect(await rootPx(page)).toBe('16px');
  const row = '[data-testid^="ranking-table-row-"]';
  const meta = '[data-testid="ranking-table-th-price"]';
  await expect(page.locator(row).first()).toBeVisible();
  expect(await fontPx(page, '[data-testid="markets-subtitle"]')).toBe('17px'); // section text 1.0625 rem
  expect(await fontPx(page, row)).toBe('15px'); // table rows 0.9375 rem
  expect(await fontPx(page, meta)).toBe('14px'); // meta 0.875 rem
  const bodyText = '[data-testid="ranking-view-all"]'; // a `text-body` element
  expect(await fontPx(page, bodyText)).toBe('16px'); // body text 1 rem

  const expected = { sm: 14, md: 16, lg: 18, xl: 20 } as const;
  for (const size of ['sm', 'lg', 'xl', 'md'] as const) {
    await page.goto('/settings');
    await expect(page.getByTestId('page-settings')).toBeVisible();
    await page.getByTestId(`settings-font-${size}`).click();
    await expect(page.locator('html')).toHaveAttribute('data-font-size', size);
    expect(await rootPx(page)).toBe(`${expected[size]}px`);
    for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(vp);
      for (const path of ['/', '/markets/crypto', '/settings']) {
        await page.goto(path);
        await expectNoSiteOverflow(page, `${size} ${path} ${vp.width}`);
        // The language toggle is never hidden and its flag never shrinks below 20 × 14 px.
        const flag = page.getByTestId('lang-toggle').locator('[data-testid^="flag-"]');
        await expect(flag).toBeVisible();
        const box = (await flag.boundingBox())!;
        expect(box.width, `${size} ${path} ${vp.width} flag`).toBeGreaterThanOrEqual(20);
        expect(box.height, `${size} ${path} ${vp.width} flag`).toBeGreaterThanOrEqual(14);
        expect(box.x + box.width, `${size} ${path} ${vp.width} flag`).toBeLessThanOrEqual(vp.width);
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    // Body text scales with the root: body = 1 rem.
    await page.goto('/markets/crypto');
    await expect(page.getByTestId('page-markets')).toBeVisible();
    await expect(page.locator(row).first()).toBeVisible();
    expect(await fontPx(page, row)).toBe(`${expected[size] * 0.9375}px`);
    expect(await fontPx(page, meta)).toBe(`${expected[size] * 0.875}px`);
    expect(await fontPx(page, bodyText)).toBe(`${expected[size]}px`);
  }

  // The chart canvas resizes to its container without overflow.
  await page.goto('/settings');
  await expect(page.getByTestId('page-settings')).toBeVisible();
  await page.getByTestId('settings-font-xl').click();
  await page.goto('/chart/BTCUSDT');
  const root = page.getByTestId('chart-root');
  await expect(root).toHaveAttribute('data-candle-count', '1000');
  const fits = await page.evaluate(() => {
    const r = document.querySelector('[data-testid="chart-root"]') as HTMLElement;
    const box = r.getBoundingClientRect();
    const canvases = Array.from(r.querySelectorAll('canvas')).map((c) => c.getBoundingClientRect().right - box.right);
    return { canvasOver: Math.max(...canvases), page: document.documentElement.scrollWidth - window.innerWidth };
  });
  expect(fits.canvasOver).toBeLessThanOrEqual(1);
  expect(fits.page).toBeLessThanOrEqual(0);
});

test('AC-SET-03 theme System follows the OS, explicit choices override it', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark'); // first visit is dark (AC-THEME-01)

  await page.goto('/settings');
  await expect(page.getByTestId('page-settings')).toBeVisible();
  await page.getByTestId('settings-theme-system').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.emulateMedia({ colorScheme: 'dark' }); // live change, no reload
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

  // The chart follows too.
  await page.goto('/chart/BTCUSDT');
  const chart = page.getByTestId('chart-root');
  await expect(chart).toHaveAttribute('data-candle-count', '1000');
  const bg = (hex: string) => hex.toLowerCase();
  const lightBg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--color-bg').trim());
  expect(bg((await chart.getAttribute('data-chart-background'))!)).toBe(bg(lightBg));
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect.poll(async () => (await chart.getAttribute('data-chart-background'))!.toLowerCase()).not.toBe(bg(lightBg));

  // An explicit Light / Dark ignores the OS.
  await page.goto('/settings');
  await expect(page.getByTestId('page-settings')).toBeVisible();
  await page.getByTestId('settings-theme-light').click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByTestId('settings-theme-dark').click();
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('AC-SET-05 number format and default timeframe', async ({ page, request }) => {
  const tickers = await api<Ticker[]>(request, '/market/tickers');
  const symbols = await api<{ symbol: string; pricePrecision: number }[]>(request, '/market/symbols');
  const eth = tickers.find((t) => t.symbol === 'ETHUSDT')!;
  const digits = symbols.find((s) => s.symbol === 'ETHUSDT')!.pricePrecision;

  // Until chosen the number format follows the language (AC-I18N-04): vi → 1.234,56.
  await page.goto('/chart/BTCUSDT');
  await expect(page.getByTestId('market-price-ETHUSDT')).toHaveText(sep(eth.lastPrice, digits, 'comma'));

  // vi + `1,234.56` → "." decimals, "," grouping on the market list and the coin page.
  await page.goto('/settings');
  await expect(page.getByTestId('page-settings')).toBeVisible();
  await page.getByTestId('settings-number-dot_decimal').click();
  await page.goto('/chart/BTCUSDT');
  await expect(page.getByTestId('market-price-ETHUSDT')).toHaveText(sep(eth.lastPrice, digits, 'dot'));
  await page.goto('/symbols/ETHUSDT');
  await expect(page.getByTestId('coin-price')).toContainText(sep(eth.lastPrice, digits, 'dot'));

  // en + `1.234,56` → the opposite.
  await page.goto('/settings');
  await expect(page.getByTestId('page-settings')).toBeVisible();
  await page.getByTestId('settings-language').selectOption('en');
  await page.getByTestId('settings-number-comma_decimal').click();
  await page.goto('/chart/BTCUSDT');
  await expect(page.getByTestId('market-price-ETHUSDT')).toHaveText(sep(eth.lastPrice, digits, 'comma'));
  await page.goto('/symbols/ETHUSDT');
  await expect(page.getByTestId('coin-price')).toContainText(sep(eth.lastPrice, digits, 'comma'));

  // Default timeframe 4h: `/chart/BTCUSDT` without `?tf` opens 4h (and requests 4h candles); `?tf=15m` still wins.
  await page.goto('/settings');
  await expect(page.getByTestId('page-settings')).toBeVisible();
  await page.getByTestId('settings-timeframe-4h').click();
  const req4h = page.waitForRequest((r) => r.url().includes('/market/klines') && r.url().includes('interval=4h'));
  await page.goto('/chart/BTCUSDT');
  await req4h;
  await expect(page.getByTestId('tf-4h')).toHaveAttribute('aria-pressed', 'true');
  const req15 = page.waitForRequest((r) => r.url().includes('/market/klines') && r.url().includes('interval=15m'));
  await page.goto('/chart/BTCUSDT?tf=15m');
  await req15;
  await expect(page.getByTestId('tf-15m')).toHaveAttribute('aria-pressed', 'true');
});

test('AC-SET-04 reduce motion stops the video and every animation', async ({ page }) => {
  // The e2e run has the OS "reduce motion" on; start from "no preference" (switch off): the video is there.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-reduce-motion', 'false');
  await expect(page.getByTestId('hero-video')).toBeVisible();
  await expect(page.getByTestId('hero-poster')).toHaveCount(0);

  // Switch on: no <video>, the poster image instead; menu and skeleton durations are 0 s.
  await page.goto('/settings');
  await expect(page.getByTestId('page-settings')).toBeVisible();
  await page.getByTestId('settings-reduce-motion').click();
  await expect(page.locator('html')).toHaveAttribute('data-reduce-motion', 'true');
  await page.goto('/');
  await expect(page.getByTestId('hero-video')).toHaveCount(0);
  await expect(page.locator('video')).toHaveCount(0);
  await expect(page.getByTestId('hero-poster')).toHaveAttribute('src', /^\/media\/.+\.webp$/);
  await expectHeroContentOnTop(page); // the poster must not cover the headline and buttons either
  // … on a phone too (390×844), then back to the default viewport.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByTestId('hero-poster')).toBeVisible();
  await expect(page.locator('video')).toHaveCount(0);
  await expectHeroContentOnTop(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  await expect(page.getByTestId('page-home')).toBeVisible();
  await page.getByTestId('nav-markets').click();
  await expect(page.getByTestId('nav-markets-panel')).toBeVisible();
  const durations = await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.className = 'skeleton';
    document.body.append(probe);
    const menu = getComputedStyle(document.querySelector('[data-testid="nav-markets-panel"]')!).transitionDuration;
    const skeleton = getComputedStyle(probe).animationDuration;
    probe.remove();
    return { menu, skeleton };
  });
  for (const d of durations.menu.split(',')) expect(parseFloat(d)).toBe(0);
  expect(parseFloat(durations.skeleton)).toBe(0);

  // Switch off again, but the OS asks for reduced motion → same result, live.
  await page.goto('/settings');
  await expect(page.getByTestId('page-settings')).toBeVisible();
  await page.getByTestId('settings-reduce-motion').click();
  await expect(page.locator('html')).toHaveAttribute('data-reduce-motion', 'false');
  await page.goto('/');
  await expect(page.getByTestId('hero-video')).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('html')).toHaveAttribute('data-reduce-motion', 'true');
  await expect(page.getByTestId('hero-video')).toHaveCount(0);
  await expect(page.getByTestId('hero-poster')).toBeVisible();
  // … and the menu and skeleton durations are 0 s as well.
  await page.getByTestId('nav-markets').click();
  await expect(page.getByTestId('nav-markets-panel')).toBeVisible();
  const osDurations = await menuAndSkeletonDurations(page);
  for (const d of osDurations.menu.split(',')) expect(parseFloat(d)).toBe(0);
  expect(parseFloat(osDurations.skeleton)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('nav-markets-panel')).toBeHidden();

  // Switch off and no OS preference → the video is back.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('html')).toHaveAttribute('data-reduce-motion', 'false');
  await expect(page.getByTestId('hero-video')).toBeVisible();
});

/** Computed open-transition duration of the Markets menu panel and animation duration of a skeleton probe. */
function menuAndSkeletonDurations(page: Page) {
  return page.evaluate(() => {
    const probe = document.createElement('div');
    probe.className = 'skeleton';
    document.body.append(probe);
    const menu = getComputedStyle(document.querySelector('[data-testid="nav-markets-panel"]')!).transitionDuration;
    const skeleton = getComputedStyle(probe).animationDuration;
    probe.remove();
    return { menu, skeleton };
  });
}
