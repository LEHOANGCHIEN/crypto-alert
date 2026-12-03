import { test, expect, type Page } from '@playwright/test';
import { resetApp } from '../../helpers/reset';

test.beforeEach(async ({ request }) => resetApp(request));

const style = (page: Page, testId: string, props: string[]) =>
  page.getByTestId(testId).first().evaluate((e, p) => {
    const cs = getComputedStyle(e);
    return Object.fromEntries(p.map((k) => [k, cs.getPropertyValue(k)]));
  }, props);

test('AC-UI-12 restrained visual rules: radius, shadow and motion', async ({ page }) => {
  // The e2e run has the OS "reduce motion" on; this spec checks the real durations first.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-font-size', 'md');

  // Site cards: radius 8 px, no shadow (market summary card).
  await expect(page.getByTestId('summary-card-BTCUSDT')).toBeVisible();
  const summary = await page.getByTestId('summary-card-BTCUSDT').locator('> div').first().evaluate((e) => ({ radius: getComputedStyle(e).borderRadius, shadow: getComputedStyle(e).boxShadow }));
  expect(summary).toEqual({ radius: '8px', shadow: 'none' });

  // Header buttons radius 6 px.
  expect((await style(page, 'search-trigger', ['border-radius']))['border-radius']).toBe('6px');
  expect((await style(page, 'lang-toggle', ['border-radius']))['border-radius']).toBe('6px');

  // Open mega-menu: radius 8 px, a real shadow, 140 ms transitions (≤ 150 ms).
  await page.getByTestId('nav-markets').click();
  const panel = 'nav-markets-panel';
  await expect(page.getByTestId(panel)).toBeVisible();
  const menu = await style(page, panel, ['border-radius', 'box-shadow', 'transition-duration']);
  expect(menu['border-radius']).toBe('8px');
  expect(menu['box-shadow']).not.toBe('none');
  const durations = menu['transition-duration'].split(',').map((d) => parseFloat(d) * 1000);
  expect(durations.length).toBeGreaterThan(0);
  for (const d of durations) expect(d).toBe(140);

  // Settings: a section card is 8 px / no shadow; inputs 6 px.
  await page.goto('/settings');
  const card = page.getByTestId('settings-section-display').locator('> div').first();
  const cardStyle = await card.evaluate((e) => ({ r: getComputedStyle(e).borderRadius, s: getComputedStyle(e).boxShadow }));
  expect(cardStyle).toEqual({ r: '8px', s: 'none' });
  expect((await style(page, 'settings-timezone', ['border-radius']))['border-radius']).toBe('6px');

  // Reduce motion on (Settings switch): the same panel opens with 0 s transitions.
  await page.getByTestId('settings-reduce-motion').click();
  await expect(page.locator('html')).toHaveAttribute('data-reduce-motion', 'true');
  await page.getByTestId('nav-markets').click();
  await expect(page.getByTestId(panel)).toBeVisible();
  const reduced = await style(page, panel, ['transition-duration']);
  for (const d of reduced['transition-duration'].split(',')) expect(parseFloat(d)).toBe(0);
});
