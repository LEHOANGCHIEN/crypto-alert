import { expect, test, type Page } from '@playwright/test';
import { aiCalls } from '../../helpers/ai';
import { loginViaUi } from '../../helpers/auth';
import { ask, lastAnswer, openDock } from '../../helpers/assistant';
import { newVisitor } from '../../helpers/community';
import { api, type ScreenerRow } from '../../helpers/markets';
import { expectNoSiteOverflow } from '../../helpers/overflow';
import { resetApp } from '../../helpers/reset';

test.beforeEach(async ({ request }) => resetApp(request));

const rowSymbols = (page: Page) =>
  page.locator('[data-testid^="screener-table-row-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.replace('screener-table-row-', '')));

/** Fills the text field, presses "Lọc" and returns the API answer. */
async function describe(page: Page, text: string): Promise<{ cached: boolean; unmatched: string[] }> {
  await page.getByTestId('screener-nl-input').fill(text);
  const answer = page.waitForResponse((r) => r.url().endsWith('/api/v1/screener/parse') && r.request().method() === 'POST');
  await page.getByTestId('screener-nl-submit').click();
  const res = await answer;
  expect(res.status()).toBe(200);
  return ((await res.json()) as { data: { cached: boolean; unmatched: string[] } }).data;
}

test('AC-ASST-05 screener filter described in words, on /screener and in the assistant', async ({ page, request, browser }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await loginViaUi(page);
  await page.goto('/screener');
  await expect(page.getByTestId('screener-count')).toBeVisible();

  // The text sets the URL exactly as the chips would; the chips and the table follow.
  const first = await describe(page, 'vốn hoá trên 10 tỷ, rsi dưới 30');
  expect(first).toMatchObject({ cached: false, unmatched: [] });
  await expect(page).toHaveURL(/[?&]cap=gt10b(&|$)/);
  await expect(page).toHaveURL(/[?&]rsi=lt30(&|$)/);
  await expect(page.getByTestId('chip-cap')).toHaveAttribute('data-active', 'true');
  await expect(page.getByTestId('chip-rsi')).toHaveAttribute('data-active', 'true');
  const { rows } = await api<{ rows: ScreenerRow[] }>(request, '/screener');
  const expected = rows.filter((r) => r.quoteVolume >= 100_000 && r.marketCapUsd !== null && r.marketCapUsd > 10e9 && r.rsi14 !== null && r.rsi14 < 30).map((r) => r.symbol);
  if (expected.length === 0) await expect(page.getByTestId('screener-empty')).toBeVisible();
  else await expect.poll(async () => (await rowSymbols(page)).sort()).toEqual([...expected].sort());
  expect((await aiCalls(request)).counts['screener-nl']).toBe(1);

  // The same text again: cached, no new request.
  expect(await describe(page, 'vốn hoá trên 10 tỷ, rsi dưới 30')).toMatchObject({ cached: true });
  expect((await aiCalls(request)).counts['screener-nl']).toBe(1);

  // A condition the filters cannot express → "Không lọc chính xác được: …".
  const partly = await describe(page, 'tăng 24h trên 5, có đội ngũ mạnh');
  expect(partly.unmatched).toEqual(['có đội ngũ mạnh']);
  await expect(page.getByTestId('screener-nl-unmatched')).toHaveText('Không lọc chính xác được: có đội ngũ mạnh');
  await expect(page).toHaveURL(/[?&]ch24=gt5(&|$)/);

  // In the dock: the screen card (≤ 10 rows), and "Mở trong Screener" shows the same first rows in the same order.
  await page.goto('/');
  await expect(page.getByTestId('page-home')).toBeVisible();
  await openDock(page);
  await ask(page, 'Lọc coin vốn hoá trên 10 tỷ');
  const card = lastAnswer(page).getByTestId('assistant-screen-card');
  await expect(card).toBeVisible();
  const cardRows = card.getByTestId('assistant-screen-row');
  const count = await cardRows.count();
  expect(count).toBeGreaterThan(0);
  expect(count).toBeLessThanOrEqual(10);
  // RSI column (review 7f, ruling 2): the header is visible and every row has an RSI cell.
  await expect(card.getByTestId('assistant-screen-rsi')).toBeVisible();
  await expect(card.getByTestId('assistant-screen-rsi')).toHaveText('RSI');
  await expect(card.getByTestId('assistant-screen-rsi-cell')).toHaveCount(count);
  const cardSymbols = await cardRows.evaluateAll((els) => els.map((e) => e.getAttribute('data-symbol')!));
  await card.getByTestId('assistant-screen-open').click();
  await expect(page).toHaveURL(/\/screener\?cap=gt10b&sort=marketCap&dir=desc$/);
  await expect(page.getByTestId('page-screener')).toBeVisible();
  await expect.poll(async () => (await rowSymbols(page)).slice(0, cardSymbols.length)).toEqual(cardSymbols);

  // 390×844 (design gate): no market-cap column and no horizontal scroll, in the dock and on /assistant.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await openDock(page);
  const phoneCard = page.getByTestId('assistant-screen-card').last();
  await expect(phoneCard).toBeVisible();
  await expect(phoneCard.getByTestId('assistant-screen-cap')).toBeHidden();
  await expect(phoneCard.getByTestId('assistant-screen-rsi')).toBeVisible();
  await expect.poll(() => phoneCard.locator('table').evaluate((t) => t.parentElement!.scrollWidth - t.parentElement!.clientWidth)).toBeLessThanOrEqual(0);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.getByTestId('assistant-expand').click();
  await expect(page.getByTestId('assistant-screen-card')).toBeVisible();
  await expect(page.getByTestId('assistant-screen-cap')).toBeHidden();
  await expectNoSiteOverflow(page, '/assistant at 390');

  // A guest sees the field disabled with the login text.
  const guest = await newVisitor(browser);
  await guest.goto('/screener');
  await expect(guest.getByTestId('screener-count')).toBeVisible();
  await expect(guest.getByTestId('screener-nl-input')).toBeDisabled();
  await expect(guest.getByTestId('screener-nl-submit')).toBeDisabled();
  await expect(guest.getByTestId('screener-nl-login')).toContainText('Đăng nhập để dùng');
  await guest.context().close();
});
