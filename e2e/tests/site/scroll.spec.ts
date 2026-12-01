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
});
