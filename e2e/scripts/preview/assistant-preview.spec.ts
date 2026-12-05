import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { setAiEnabled } from '../../helpers/ai';
import { loginViaUi } from '../../helpers/auth';
import { pushTick } from '../../helpers/market';
import { prepareNews } from '../../helpers/news';
import { resetApp } from '../../helpers/reset';
import { chooseTheme } from '../../helpers/theme';

/** Phase 7f design gate (PLAN-7f §16): the assistant screens in vi, 1440×900 dark + light and 390×844 dark. */
const DIR = process.env.PREVIEW_DIR ?? join(__dirname, '../../test-results/assistant-preview');
const VARIANTS = [
  { name: '1440-dark', width: 1440, height: 900, theme: 'dark' },
  { name: '1440-light', width: 1440, height: 900, theme: 'light' },
  { name: '390-dark', width: 390, height: 844, theme: 'dark' },
] as const;

/** Toasts (e.g. "1 unread notification" after login) last 5 s: wait until they are gone so they do not cover the dock. */
async function shot(page: Page, variant: string, name: string) {
  await expect(page.getByTestId('toast')).toHaveCount(0, { timeout: 10_000 });
  await page.screenshot({ path: join(DIR, `${name}-${variant}.png`) });
}

async function openDock(page: Page) {
  const dock = page.getByTestId('assistant-dock');
  await expect(page.getByTestId('user-menu')).toBeAttached(); // auth known: a dock left open is rendered now
  if (!(await dock.isVisible())) await page.getByTestId('assistant-button').click();
  await expect(dock).toBeVisible();
}

async function ask(page: Page, text: string) {
  const answers = page.getByTestId('assistant-message');
  const before = await answers.count();
  await page.getByTestId('assistant-input').fill(text);
  await page.getByTestId('assistant-send').click();
  await expect(answers).toHaveCount(before + 1);
  await expect(page.getByTestId('assistant-waiting')).toHaveCount(0);
}

for (const v of VARIANTS) {
  test(`assistant preview ${v.name}`, async ({ page, request }) => {
    mkdirSync(DIR, { recursive: true });
    await resetApp(request);
    await prepareNews(request);
    await pushTick(request, 'BTCUSDT', 60000);
    await page.setViewportSize({ width: v.width, height: v.height });
    await loginViaUi(page);
    await chooseTheme(page, v.theme);

    // 5. Empty dock with the suggestion chips.
    await page.goto('/');
    await openDock(page);
    await expect(page.getByTestId('assistant-suggestion')).toHaveCount(4);
    await shot(page, v.name, '05-dock-empty');

    // 1. On the BTC page: tool chip, answer with a citation, meta line; then a price question.
    await page.goto('/symbols/BTCUSDT');
    await openDock(page);
    await expect(page.getByTestId('assistant-context')).toHaveText('Đang xem BTCUSDT');
    await ask(page, 'Có tin gì về BTC tuần này?');
    await expect(page.getByTestId('assistant-cite').first()).toBeVisible();
    await ask(page, 'Giá BTC hiện tại thế nào?');
    await shot(page, v.name, '01-dock-symbol');

    // 2. Alert draft: pending, then created.
    await page.getByTestId('assistant-new').click();
    await ask(page, 'Báo tôi khi BTC xuống dưới 55000');
    await expect(page.getByTestId('assistant-alert-card')).toHaveAttribute('data-status', 'pending');
    await expect(page.getByTestId('assistant-alert-count')).toBeVisible();
    await shot(page, v.name, '02a-alert-pending');
    await page.getByTestId('assistant-alert-create').click();
    await expect(page.getByTestId('assistant-alert-card')).toHaveAttribute('data-status', 'created');
    await shot(page, v.name, '02b-alert-created');

    // 3. Screen card.
    await page.getByTestId('assistant-new').click();
    await ask(page, 'Lọc coin vốn hoá trên 10 tỷ');
    await expect(page.getByTestId('assistant-screen-card')).toBeVisible();
    await shot(page, v.name, '03-screen-card');

    // 4. /assistant with the 3 conversations, the first one open.
    await page.getByTestId('assistant-expand').click();
    await expect(page.getByTestId('assistant-page')).toBeVisible();
    if (v.width < 768) {
      await shot(page, v.name, '04a-assistant-page');
      await page.getByTestId('assistant-list-toggle').click();
    }
    await expect(page.getByTestId('assistant-conversation')).toHaveCount(3);
    await shot(page, v.name, v.width < 768 ? '04b-assistant-page-list' : '04-assistant-page');

    // 6. /screener: the text field with an "unmatched" line.
    await page.goto('/screener');
    await page.getByTestId('screener-nl-input').fill('tăng 24h trên 5, có đội ngũ mạnh');
    await page.getByTestId('screener-nl-submit').click();
    await expect(page.getByTestId('screener-nl-unmatched')).toBeVisible();
    await shot(page, v.name, '06-screener-nl');

    // 7. Assistant off.
    await setAiEnabled(request, false);
    await page.goto('/');
    await openDock(page);
    await page.getByTestId('assistant-new').click();
    await expect(page.getByTestId('assistant-off')).toBeVisible();
    await shot(page, v.name, '07-off');
    await setAiEnabled(request, true);
  });
}
