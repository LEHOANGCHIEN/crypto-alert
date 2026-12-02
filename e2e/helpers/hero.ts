import { expect, type Page } from '@playwright/test';

/**
 * The hero headline and both buttons are painted above the background media (video or poster): the topmost element at
 * the centre of each one is the element itself or one of its descendants. `toBeVisible` / `getClientRects` do not check
 * occlusion, so this is the check that catches media covering the content.
 */
export async function expectHeroContentOnTop(page: Page): Promise<void> {
  for (const id of ['home-title', 'home-open-chart', 'home-view-markets']) {
    const onTop = await page.getByTestId(id).evaluate((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { ok: hit !== null && (hit === el || el.contains(hit)), hit: hit ? `${hit.tagName}[data-testid=${hit.getAttribute('data-testid')}]` : 'null' };
    });
    expect(onTop.ok, `${id} is covered by ${onTop.hit}`).toBe(true);
  }
}
