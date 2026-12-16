import { expect, test } from '@playwright/test';
import { holdAi, setAiBudget, setAiEnabled } from '../../helpers/ai';
import { ApiUser, signUp } from '../../helpers/community';
import { ask, assistantRounds, codeOf, openDock, seedMessages, storedRows, VI_ERRORS } from '../../helpers/assistant';
import { resetApp } from '../../helpers/reset';

test.beforeEach(async ({ request }) => resetApp(request));

const QUESTION = 'Giá BTC hiện tại thế nào?';

test('AC-ASST-07 assistant off, budgets, loop limit, busy and the daily limit', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const person = await signUp(page, 'Limit Tester');
  const me = await ApiUser.login(person);
  const message = (text = QUESTION) => me.send('POST', '/assistant/messages', { text, locale: 'vi' });
  await page.goto('/');
  await expect(page.getByTestId('page-home')).toBeVisible();
  await openDock(page);
  const input = page.getByTestId('assistant-input');
  const send = page.getByTestId('assistant-send');

  // AI off: sending fails with ASSISTANT_OFF, the typed text stays in the box, the dock shows the off state, nothing is stored.
  await input.fill(QUESTION);
  await setAiEnabled(request, false);
  await send.click();
  await expect(page.getByTestId('assistant-error')).toBeVisible();
  await expect(page.getByTestId('assistant-off')).toHaveText('Trợ lý đang tắt');
  await expect(input).toHaveValue(QUESTION);
  await expect(input).toBeDisabled();
  await expect(send).toBeDisabled();
  expect(await codeOf(await message(), 503)).toBe('ASSISTANT_OFF');
  expect(await storedRows()).toEqual({ conversations: 0, messages: 0 });
  // every other page works
  await page.keyboard.press('Escape');
  await page.goto('/news');
  await expect(page.getByTestId('page-news')).toBeVisible();
  await page.goto('/');
  await expect(page.getByTestId('page-home')).toBeVisible();
  await setAiEnabled(request, true);

  // Budget llm:assistant 0 → the same off state.
  await setAiBudget(request, 'llm:assistant', 0);
  await page.reload();
  await openDock(page);
  await expect(page.getByTestId('assistant-off')).toHaveText('Trợ lý đang tắt');
  await expect(send).toBeDisabled();
  expect(await codeOf(await message(), 503)).toBe('ASSISTANT_OFF');

  // Budget 1 → the second round cannot reserve: AI_BUDGET_EXHAUSTED, nothing stored.
  await setAiBudget(request, 'llm:assistant', 1);
  expect(await codeOf(await message(), 503)).toBe('AI_BUDGET_EXHAUSTED');
  expect(await assistantRounds(request)).toBe(1);
  expect(await storedRows()).toEqual({ conversations: 0, messages: 0 });
  await setAiBudget(request, 'llm:assistant', 120);

  // [[loop]] → exactly 4 requests, then the translated AI_UNAVAILABLE; nothing stored.
  await page.reload();
  await openDock(page);
  await expect(page.getByTestId('assistant-off')).toHaveCount(0);
  const before = await assistantRounds(request);
  await ask(page, '[[loop]] Giá BTC', false);
  await expect(page.getByTestId('assistant-error')).toContainText(VI_ERRORS.AI_UNAVAILABLE);
  await expect(page.getByTestId('assistant-retry')).toBeVisible();
  await expect(input).toHaveValue('[[loop]] Giá BTC');
  expect((await assistantRounds(request)) - before).toBe(4);
  expect(await storedRows()).toEqual({ conversations: 0, messages: 0 });

  // Two messages at once: the second gets ASSISTANT_BUSY; the first is answered when the mock is released.
  await holdAi(request, true);
  const held = await assistantRounds(request);
  const firstMessage = message();
  await expect.poll(() => assistantRounds(request)).toBe(held + 1);
  expect(await codeOf(await message('Giá ETH thế nào?'), 409)).toBe('ASSISTANT_BUSY');
  await holdAi(request, false);
  expect((await firstMessage).status()).toBe(201);
  expect(await storedRows()).toEqual({ conversations: 1, messages: 2 });

  // The daily limit: with 30 stored messages today (1 sent + 29 seeded) the 31st → RATE_LIMITED with Retry-After; the dock shows 0.
  await seedMessages(request, person.email, 29);
  const limited = await message();
  expect(await codeOf(limited, 429)).toBe('RATE_LIMITED');
  const retryAfter = Number(limited.headers()['retry-after']);
  expect(retryAfter).toBeGreaterThan(0);
  expect(retryAfter).toBeLessThanOrEqual(86_400);
  await page.reload();
  await openDock(page);
  await expect(page.getByTestId('assistant-remaining')).toHaveText('Còn 0 lượt hôm nay');
  await expect(input).toBeDisabled();
  await expect(send).toBeDisabled();
  await me.close();
});
