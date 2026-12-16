import { expect, test } from '@playwright/test';
import { DEMO, logoutViaUi } from '../../helpers/auth';
import { ApiUser } from '../../helpers/community';
import { apiSession } from '../../helpers/alerts';
import { aiCalls } from '../../helpers/ai';
import { ask, assistantRounds, codeOf, openDock } from '../../helpers/assistant';
import { expectNoSiteOverflow } from '../../helpers/overflow';
import { resetApp } from '../../helpers/reset';

test.beforeEach(async ({ request }) => resetApp(request));

test('AC-ASST-01 assistant entry, dock, conversations and /assistant', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  // A guest clicking "Trợ lý AI" lands on /login and comes back after login: site header, then chart header.
  await page.goto('/news');
  await expect(page.getByTestId('page-news')).toBeVisible();
  await page.getByTestId('assistant-button').click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('page-login')).toBeVisible();
  await page.getByTestId('field-email').fill(DEMO.email);
  await page.getByTestId('field-password').fill(DEMO.password);
  await page.getByTestId('submit-login').click();
  await expect(page).toHaveURL(/\/news$/);
  await expect(page.getByTestId('user-menu')).toBeVisible();
  await logoutViaUi(page);
  await page.goto('/chart/BTCUSDT');
  await expect(page.getByTestId('assistant-button')).toBeVisible();
  await page.getByTestId('assistant-button').click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('page-login')).toBeVisible();
  await page.getByTestId('field-email').fill(DEMO.email);
  await page.getByTestId('field-password').fill(DEMO.password);
  await page.getByTestId('submit-login').click();
  await expect(page).toHaveURL(/\/chart\/BTCUSDT$/);
  await expect(page.getByTestId('user-menu')).toBeVisible();

  // Logged in: the dock opens on /, /symbols/BTCUSDT (chip "Đang xem BTCUSDT") and /chart/BTCUSDT; opening it calls no AI.
  expect(await assistantRounds(request)).toBe(0);
  const countsBefore = (await aiCalls(request)).counts; // every AI counter (assistant, screener-nl, embed, news…), not only `assistant`
  await page.goto('/');
  await openDock(page);
  await expect(page.getByTestId('assistant-context')).toHaveCount(0);
  const suggestions = page.getByTestId('assistant-suggestion');
  await expect(suggestions).toHaveCount(4);
  await expect(suggestions).toHaveText(['Coin nào tăng mạnh nhất hôm nay?', 'Tóm tắt tin BTC tuần này', 'Lọc coin vốn hoá trên 1 tỷ, RSI dưới 30', 'Báo tôi khi BTC xuống dưới <giá>']);
  await suggestions.nth(1).click(); // fills the box, sends nothing
  await expect(page.getByTestId('assistant-input')).toHaveValue('Tóm tắt tin BTC tuần này');
  await expect(page.getByTestId('assistant-user-message')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('assistant-dock')).toHaveCount(0);

  await page.goto('/symbols/BTCUSDT');
  await openDock(page);
  await expect(page.getByTestId('assistant-context')).toHaveText('Đang xem BTCUSDT');
  await page.getByTestId('assistant-close').click();
  await page.goto('/chart/BTCUSDT');
  await openDock(page);
  await expect(page.getByTestId('assistant-context')).toHaveText('Đang xem BTCUSDT');
  expect(await assistantRounds(request)).toBe(0);
  expect((await aiCalls(request)).counts).toEqual(countsBefore);

  // Two messages in one conversation, then "+ Mới" starts an empty one; a message there makes a second conversation.
  await ask(page, 'Giá BTC hiện tại thế nào?');
  await ask(page, 'Giá ETH thế nào?');
  await expect(page.getByTestId('assistant-user-message')).toHaveCount(2);
  await page.getByTestId('assistant-new').click();
  await expect(page.getByTestId('assistant-user-message')).toHaveCount(0);
  await expect(page.getByTestId('assistant-suggestion')).toHaveCount(4);
  await ask(page, 'Giá SOL thế nào?');
  const token = apiSession(request);
  const list = async () => {
    const res = await request.get('/api/v1/assistant/conversations', { headers: { Authorization: `Bearer ${await token()}` } });
    return ((await res.json()) as { data: { items: { id: number; title: string }[] } }).data.items;
  };
  const [second, first] = await list();
  expect([second.title, first.title]).toEqual(['Giá SOL thế nào?', 'Giá BTC hiện tại thế nào?']);
  const rounds = await assistantRounds(request);
  expect(rounds).toBe(6);
  const countsAfterAsks = (await aiCalls(request)).counts;

  // /assistant lists both, newest first; ?c=<id> opens one with all its messages after a reload.
  await page.getByTestId('assistant-expand').click();
  await expect(page).toHaveURL(new RegExp(`/assistant\\?c=${second.id}$`));
  await expect(page.getByTestId('assistant-page')).toBeVisible();
  const rows = page.getByTestId('assistant-conversation');
  await expect(rows).toHaveCount(2);
  expect(await rows.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-id'))))).toEqual([second.id, first.id]);
  await page.goto(`/assistant?c=${first.id}`);
  await page.reload();
  await expect(page.getByTestId('assistant-user-message')).toHaveText(['Giá BTC hiện tại thế nào?', 'Giá ETH thế nào?']);
  await expect(page.getByTestId('assistant-message')).toHaveCount(2);

  // Deleting one removes it from the list; its URL then shows "Không tìm thấy cuộc trò chuyện".
  await page.locator(`[data-testid="assistant-conversation"][data-id="${second.id}"]`).getByTestId('assistant-conversation-delete').click();
  await page.getByTestId('confirm-ok').click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute('data-id', String(first.id));
  await page.goto(`/assistant?c=${second.id}`);
  await expect(page.getByTestId('assistant-not-found')).toContainText('Không tìm thấy cuộc trò chuyện');

  // Another user's conversation id → CONVERSATION_NOT_FOUND.
  const other = await ApiUser.create('Other Reader');
  expect(await codeOf(await other.send('GET', `/assistant/conversations/${first.id}`), 404)).toBe('CONVERSATION_NOT_FOUND');
  expect(await codeOf(await other.send('DELETE', `/assistant/conversations/${first.id}`), 404)).toBe('CONVERSATION_NOT_FOUND');
  expect(await codeOf(await other.send('POST', '/assistant/messages', { conversationId: first.id, text: 'Giá BTC?', locale: 'vi' }), 404)).toBe('CONVERSATION_NOT_FOUND');
  await other.close();

  // 390×844: the dock is a full-screen sheet without horizontal scroll; /assistant without horizontal scroll.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await openDock(page);
  const box = (await page.getByTestId('assistant-dock').boundingBox())!;
  expect([box.x, box.y, box.width, box.height]).toEqual([0, 0, 390, 844]);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await expect
    .poll(() => page.getByTestId('assistant-dock').evaluate((e) => e.scrollWidth - e.clientWidth))
    .toBeLessThanOrEqual(0);
  await page.getByTestId('assistant-close').click();
  await page.goto(`/assistant?c=${first.id}`);
  await expect(page.getByTestId('assistant-message')).toHaveCount(2);
  await expectNoSiteOverflow(page, '/assistant at 390');

  // None of the views above called the AI.
  expect(await assistantRounds(request)).toBe(rounds);
  expect((await aiCalls(request)).counts).toEqual(countsAfterAsks);
});
