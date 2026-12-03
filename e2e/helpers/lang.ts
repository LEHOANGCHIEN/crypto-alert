import { expect, type Page } from '@playwright/test';

/**
 * Sets the UI language through the header `lang-toggle` (one button that shows the current code and switches to the
 * other language, AC-UI-11). Clicks only when the page is not already in that language, then checks the new code.
 */
export async function setLanguage(page: Page, lang: 'vi' | 'en'): Promise<void> {
  const toggle = page.getByTestId('lang-toggle');
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute('data-lang')) !== lang) await toggle.click();
  await expect(toggle).toHaveText(lang === 'vi' ? 'VI' : 'EN');
  await expect(page.locator('html')).toHaveAttribute('lang', lang);
}
