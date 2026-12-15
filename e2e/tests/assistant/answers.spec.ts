import { expect, test } from '@playwright/test';
import { aiCalls } from '../../helpers/ai';
import { loginViaUi } from '../../helpers/auth';
import { ApiUser, signUp } from '../../helpers/community';
import { ask, assistantRounds, lastAnswer, openDock } from '../../helpers/assistant';
import { setLanguage } from '../../helpers/lang';
import { pushTick } from '../../helpers/market';
import { api } from '../../helpers/markets';
import { prepareNews } from '../../helpers/news';
import { resetApp } from '../../helpers/reset';

test.beforeEach(async ({ request }) => resetApp(request));

const TOOLS = ['get_market_snapshot', 'get_technicals', 'get_price_history', 'get_derivatives', 'get_market_overview', 'search_news', 'screen_coins', 'draft_alert', 'decline'];

test('AC-ASST-02 answer from a market tool, meta line, payload without account data', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const person = await signUp(page, 'Payload Probe');
  const me = await ApiUser.login(person);
  const remaining = async () => (await me.ok<{ enabled: boolean; remainingToday: number }>('GET', '/assistant/status')).remainingToday;
  expect(await remaining()).toBe(30);

  await pushTick(request, 'BTCUSDT', 61234.5);
  await page.goto('/');
  await openDock(page);
  await expect(page.getByTestId('assistant-remaining')).toHaveText('Còn 30 lượt hôm nay');
  await ask(page, 'Giá BTC hiện tại thế nào?');

  // Tool chip, the number in the Vietnamese format, the meta line with the data time and the disclaimer.
  const answer = lastAnswer(page);
  await expect(answer.getByTestId('assistant-tool')).toHaveText(['✓Lấy dữ liệu thị trường BTCUSDT']);
  await expect(answer.getByTestId('assistant-tool')).toHaveAttribute('data-tool', 'get_market_snapshot');
  await expect(answer.getByTestId('assistant-answer')).toContainText('61.234,5');
  await expect(answer.getByTestId('assistant-meta')).toHaveText(/^Số liệu lúc \d{2}:\d{2}\. Không phải lời khuyên đầu tư\.$/);

  // Exactly 2 model requests; the payloads carry the tool declarations and nothing about the user.
  const calls = await aiCalls(request);
  expect(calls.counts.assistant).toBe(2);
  const payloads = calls.payloads.filter((p) => p.task === 'assistant');
  expect(payloads).toHaveLength(2);
  for (const p of payloads) {
    const sent = JSON.parse(p.input) as { system: string; tools: { name: string; description: string }[] };
    expect(sent.tools.map((t) => t.name)).toEqual(TOOLS);
    expect(sent.system).toContain('You are the assistant of Crypto Alert');
    for (const secret of [person.email, person.username, person.displayName, '"userId"', '"user_id"']) expect(p.input).not.toContain(secret);
  }

  // The remaining count drops by 1 (API and dock).
  expect(await remaining()).toBe(29);
  await expect(page.getByTestId('assistant-remaining')).toHaveText('Còn 29 lượt hôm nay');

  // In English, an English question gets the English number format.
  await page.keyboard.press('Escape');
  await setLanguage(page, 'en');
  await openDock(page);
  await ask(page, 'What is the BTC price now?');
  await expect(lastAnswer(page).getByTestId('assistant-answer')).toContainText('61,234.5');
  await expect(lastAnswer(page).getByTestId('assistant-tool')).toHaveText(['✓Market data BTCUSDT']);
  await expect(lastAnswer(page).getByTestId('assistant-meta')).toContainText('Not investment advice.');
  expect(await assistantRounds(request)).toBe(4);
  expect(await remaining()).toBe(28);
  await me.close();
});

test('AC-ASST-03 answers cite the stored news they used', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await prepareNews(request);
  await loginViaUi(page);
  await openDock(page);

  // The chip, [1] linking to an article returned by search_news in this turn, its source in the meta line.
  await ask(page, 'Có tin gì về ETH?');
  const answer = lastAnswer(page);
  await expect(answer.getByTestId('assistant-tool')).toHaveText(['✓Tìm tin liên quan']);
  const cite = answer.getByTestId('assistant-cite');
  await expect(cite).toHaveText('[1]');
  const id = Number((await cite.getAttribute('href'))!.replace('/news/', ''));
  const rounds = (await aiCalls(request)).payloads.filter((p) => p.task === 'assistant');
  const returned = (JSON.parse(rounds.at(-1)!.input) as { contents: { parts: { functionResponse?: { name: string; response: { articles: { id: number }[] } } }[] }[] }).contents
    .flatMap((c) => c.parts)
    .flatMap((p) => (p.functionResponse?.name === 'search_news' ? p.functionResponse.response.articles.map((a) => a.id) : []));
  expect(returned.length).toBeGreaterThan(0);
  expect(returned).toContain(id);
  const article = await api<{ sourceName: string; title: string }>(request, `/news/${id}`);
  await expect(cite).toHaveAttribute('href', `/news/${id}`);
  await expect(answer.getByTestId('assistant-source')).toHaveText(`[1] ${article.sourceName}`);
  await expect(answer.getByTestId('assistant-meta')).toContainText('Không phải lời khuyên đầu tư.');

  // The same question again embeds nothing new (query cache).
  const embedded = (await aiCalls(request)).counts.embed;
  await ask(page, 'Có tin gì về ETH?');
  await expect(lastAnswer(page).getByTestId('assistant-cite')).toHaveText('[1]');
  expect((await aiCalls(request)).counts.embed).toBe(embedded);

  // A citation of an id the tool did not return is dropped: no link to /news/999999.
  await ask(page, '[[bad-citation]] Có tin gì về ETH?');
  await expect(lastAnswer(page).getByTestId('assistant-cite')).toHaveCount(1);
  await expect(page.locator('a[href="/news/999999"]')).toHaveCount(0);
  await expect(lastAnswer(page).getByTestId('assistant-answer')).not.toContainText('999999');

  // HTML in the model's text is shown as text (angle brackets stripped by the server): no img element.
  await ask(page, '[[html]] Có tin gì về ETH?');
  await expect(lastAnswer(page).getByTestId('assistant-answer')).toContainText('img src=x onerror=alert(1)');
  await expect(page.getByTestId('assistant-messages').locator('img')).toHaveCount(0);
});
