import { expect, type Page } from '@playwright/test';

/** Opens the "Products" mega-menu in the site header (desktop) so its items can be clicked or inspected. */
export async function openProductsMenu(page: Page): Promise<void> {
  await page.getByTestId('nav-products').click();
  await expect(page.getByTestId('nav-products-panel')).toBeVisible();
}

/** The popover is visible and its open transition is the 140 ms motion token (animations are really on). */
export async function expectPopoverMotion(panel: ReturnType<Page['getByTestId']>): Promise<void> {
  await expect(panel).toBeVisible();
  const durations = await panel.evaluate((e) => getComputedStyle(e).transitionDuration);
  for (const d of durations.split(',')) expect(parseFloat(d)).toBe(0.14);
}
