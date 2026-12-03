import { test, expect, type Page } from '@playwright/test';
import { resetApp } from '../../helpers/reset';

test.beforeEach(async ({ request }) => resetApp(request));

const scrollTop = (page: Page) => page.getByTestId('site-shell').evaluate((el) => el.scrollTop);
const scrollToBottom = (page: Page) =>
  page.getByTestId('site-shell').evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });

async function h1InViewport(page: Page) {
  await expect(page.locator('h1').first()).toBeVisible();
  const box = (await page.locator('h1').first().boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
}

async function footerHitAreas(page: Page, min: number) {
  const links = page.getByTestId('site-footer').locator('a');
  const n = await links.count();
  expect(n).toBeGreaterThan(10);
  for (let i = 0; i < n; i++) {
    const box = (await links.nth(i).boundingBox())!;
    expect(box.height, `footer link #${i} height`).toBeGreaterThanOrEqual(min - 0.5);
  }
}

test('AC-SITE-06 footer link resets scroll, Back restores it, footer hit areas are large enough', async ({ page }) => {
  for (const [size, min] of [
    [{ width: 390, height: 844 }, 44],
    [{ width: 1440, height: 900 }, 24],
  ] as const) {
    await page.setViewportSize(size);
    await page.goto('/about');
    await expect(page.getByTestId('site-footer')).toBeVisible();

    await scrollToBottom(page);
    const before = await scrollTop(page);
    expect(before).toBeGreaterThan(100);
    await footerHitAreas(page, min);

    // Footer link (client-side navigation): the new page starts at the top, h1 visible.
    await page.getByTestId('footer-link-faq').scrollIntoViewIfNeeded();
    await page.getByTestId('footer-link-faq').click();
    await expect(page).toHaveURL(/\/faq$/);
    await expect.poll(() => scrollTop(page)).toBe(0);
    await h1InViewport(page);

    // Back restores the previous position.
    await page.goBack();
    await expect(page).toHaveURL(/\/about$/);
    await expect.poll(async () => Math.abs((await scrollTop(page)) - before)).toBeLessThanOrEqual(50);

    // A link with a #hash brings that element into view instead of resetting to the top.
    await page.goto('/faq#site-footer');
    await expect(page.locator('h1').first()).toBeVisible();
    await expect.poll(() => scrollTop(page)).toBeGreaterThan(0);
    await expect(page.getByTestId('footer-title')).toBeInViewport();
  }

  // 7c4 review: a deep link still lands on its section when the cards above it load late (> 1 s after navigation).
  // The catalog responses that fill the cards above #derivatives are held until the page is more than 1 s old.
  await page.setViewportSize({ width: 390, height: 844 });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const held = '**/api/v1/catalog/global**';
  await page.route(held, async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto('/markets/crypto#derivatives');
  await page.waitForFunction(() => performance.now() > 1000); // time since the navigation started
  release();
  await expect(page.getByTestId('global-cap')).toBeVisible(); // the late data is on the page
  await expect
    .poll(async () => {
      const box = await page.locator('#derivatives').boundingBox();
      return box !== null && box.y >= 0 && box.y < 844;
    })
    .toBe(true);
  await page.unroute(held);

  // A link click that changes only the query still starts at the top (footer "Screener" on a screener preset).
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/screener?preset=large-cap');
  await expect(page.getByTestId('site-footer')).toBeVisible();
  await scrollToBottom(page);
  expect(await scrollTop(page)).toBeGreaterThan(100);
  await page.getByTestId('footer-link-products-screener').click();
  await expect(page).toHaveURL(/\/screener$/);
  await expect.poll(() => scrollTop(page)).toBe(0);

  // The page's own controls (a filter chip) keep the position.
  await page.getByTestId('site-shell').evaluate((el) => {
    el.scrollTop = 120;
  });
  const kept = await scrollTop(page);
  expect(kept).toBeGreaterThan(0);
  await expect(page.getByTestId('chip-cap-button')).toBeInViewport();
  await page.getByTestId('chip-cap-button').click();
  await page.getByTestId('chip-cap-option-gt10b').click();
  await expect(page).toHaveURL(/\/screener\?.+/);
  await expect(page.getByTestId('chip-cap')).toHaveAttribute('data-active', 'true');
  await expect.poll(async () => Math.abs((await scrollTop(page)) - kept)).toBeLessThanOrEqual(50);
});
