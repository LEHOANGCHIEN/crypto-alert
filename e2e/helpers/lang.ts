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
  // A square icon button (2 rem, like the bell) with the flag centred: 24 × 16 px at the default font size.
  const button = (await toggle.boundingBox())!;
  expect(Math.round(button.width)).toBe(32);
  expect(Math.round(button.height)).toBe(32);
  const box = (await toggle.getByTestId(`flag-${lang}`).boundingBox())!;
  expect(Math.round(box.width)).toBe(24);
  expect(Math.round(box.height)).toBe(16);
  expect(Math.abs(box.x + box.width / 2 - (button.x + button.width / 2))).toBeLessThanOrEqual(1);
  expect(Math.abs(box.y + box.height / 2 - (button.y + button.height / 2))).toBeLessThanOrEqual(1);
  await expect(toggle.getByTestId(`flag-${lang}`)).toHaveCSS('border-top-width', '1px');
  await expect(toggle.getByTestId(`flag-${lang}`)).toHaveCSS('border-top-left-radius', '2px');
}

/** Logged in: the language toggle and the bell are the same square icon button (size, radius, background, hover). */
export async function expectToggleLikeBell(page: Page): Promise<void> {
  const look = (id: string) =>
    page.getByTestId(id).evaluate((e) => {
      const s = getComputedStyle(e);
      const r = e.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), bg: s.backgroundColor, radius: s.borderRadius, border: s.borderTopWidth };
    });
  const [toggle, bell] = [await look('lang-toggle'), await look('bell')];
  expect(toggle).toEqual(bell);
  const hovered = async (id: string) => {
    await page.getByTestId(id).hover();
    await expect.poll(() => page.getByTestId(id).evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe(bell.bg);
    return page.getByTestId(id).evaluate((e) => getComputedStyle(e).backgroundColor);
  };
  expect(await hovered('lang-toggle')).toBe(await hovered('bell'));
  await page.mouse.move(0, 400);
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
