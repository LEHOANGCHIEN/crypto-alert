import { expect, type Page } from '@playwright/test';

/**
 * Chooses the theme in Settings (`/settings`, the only place besides the avatar menu and the chart header toggle: the
 * site header has no theme toggle, AC-UI-11). Optionally opens `returnTo` afterwards so the test continues on its page.
 */
export async function chooseTheme(page: Page, theme: 'light' | 'dark' | 'system', returnTo?: string): Promise<void> {
  await page.goto('/settings');
  await expect(page.getByTestId('page-settings')).toBeVisible();
  const option = page.getByTestId(`settings-theme-${theme}`);
  await option.click();
  await expect(option).toHaveAttribute('aria-checked', 'true');
  if (theme !== 'system') await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  if (returnTo) await page.goto(returnTo);
}

/** Resolves when the account setting PATCH has finished (an expired token is refreshed silently: ignore the 401). */
export function settingsSaved(page: Page) {
  return page.waitForResponse((r) => r.url().endsWith('/api/v1/users/me/settings') && r.request().method() === 'PATCH' && r.status() !== 401);
}
