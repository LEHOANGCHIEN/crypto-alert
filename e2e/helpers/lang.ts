import { expect, type Page } from '@playwright/test';

const TOGGLE = {
  vi: { name: 'Ngôn ngữ: Tiếng Việt. Chuyển sang English', other: 'en' },
  en: { name: 'Language: English. Switch to Tiếng Việt', other: 'vi' },
} as const;

/**
 * The header `lang-toggle` shows the flag of the current language (AC-UI-11): one inline SVG flag, no text, `data-lang`, the
 * accessible name and the same tooltip; the flag is about 24 × 16 px with a 1 px border.
 */
export async function expectLangToggle(page: Page, lang: 'vi' | 'en'): Promise<void> {
  const toggle = page.getByTestId('lang-toggle');
  await expect(toggle).toHaveAttribute('data-lang', lang);
  await expect(toggle).toHaveAccessibleName(TOGGLE[lang].name);
  await expect(toggle).toHaveAttribute('title', TOGGLE[lang].name);
  await expect(toggle).toHaveText('');
  await expect(toggle.getByTestId(`flag-${lang}`)).toHaveCount(1);
  await expect(toggle.getByTestId(`flag-${TOGGLE[lang].other}`)).toHaveCount(0);
  await expect(toggle.locator('svg')).toHaveCount(1);
  const box = (await toggle.getByTestId(`flag-${lang}`).boundingBox())!;
  expect(Math.round(box.width)).toBe(24);
  expect(Math.round(box.height)).toBe(16);
  await expect(toggle.getByTestId(`flag-${lang}`)).toHaveCSS('border-top-width', '1px');
  await expect(toggle.getByTestId(`flag-${lang}`)).toHaveCSS('border-top-left-radius', '2px');
}

/**
 * Sets the UI language through the header `lang-toggle` (one button that shows the flag of the current language and switches
 * to the other language, AC-UI-11). Clicks only when the page is not already in that language, then checks the new flag.
 */
export async function setLanguage(page: Page, lang: 'vi' | 'en'): Promise<void> {
  const toggle = page.getByTestId('lang-toggle');
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute('data-lang')) !== lang) await toggle.click();
  await expect(toggle).toHaveAttribute('data-lang', lang);
  await expect(toggle.getByTestId(`flag-${lang}`)).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', lang);
}
