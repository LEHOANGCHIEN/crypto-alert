import { expect, test } from '@playwright/test';
import { aiCalls, setAiEnabled } from '../../helpers/ai';
import { ApiUser, newVisitor, publishIdea, setRole, signUp, withDb, IDEA_BODY } from '../../helpers/community';
import { api, runJob } from '../../helpers/markets';
import { resetApp } from '../../helpers/reset';

test.beforeEach(async ({ request }) => resetApp(request));

test('AC-AI-05 AI moderation once per content', async ({ page, browser, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const requests = async () => (await aiCalls(request)).counts.moderate;
  const moderate = () => runJob(request, 'ai-moderate');
  const author = await ApiUser.create('Gia Huy');
  const write = (body: string) => author.ok<{ id: number }>('POST', '/minds', { symbol: 'BTCUSDT', body });

  // 12 items: one idea and 11 minds, two of them with the words the mock reacts to.
  const idea = await publishIdea(author, { title: 'Ý tưởng được AI đọc một lần' });
  const spam = await write('Nhận quà miễn phí [[block]]');
  const unsure = await write('Câu này khó nói [[review]]');
  const minds = [spam, unsure];
  for (let i = 1; i <= 9; i++) minds.push(await write(`Suy nghĩ bình thường số ${i}`));
  expect(await requests()).toBe(0); // publishing never waits for the AI

  await moderate();
  expect(await requests()).toBe(2);
  const { payloads } = await aiCalls(request);
  const batches = payloads.map((p) => JSON.parse(p.input) as { id: number; text: string }[]);
  expect(batches.map((b) => b.map((i) => i.id))).toEqual([[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], [1, 2]]); // prettier-ignore
  expect(batches.flat().map((i) => i.text)).toEqual([`Ý tưởng được AI đọc một lần\n${IDEA_BODY}`, 'Nhận quà miễn phí [[block]]', 'Câu này khó nói [[review]]', ...Array.from({ length: 9 }, (_, i) => `Suy nghĩ bình thường số ${i + 1}`)]);
  for (const item of batches.flat()) expect(Object.keys(item)).toEqual(['id', 'text']);
  for (const secret of [author.me.email, author.me.username, author.me.displayName]) expect(JSON.stringify(payloads)).not.toContain(secret);

  // Every text was read: nothing to do, and no page asks the AI.
  await moderate();
  await page.goto('/minds');
  await expect(page.getByTestId(`mind-${unsure.id}`)).toBeVisible();
  await expect(page.getByTestId(`mind-${spam.id}`)).toHaveCount(0);
  await page.goto('/ideas');
  await expect(page.getByTestId(`idea-card-${idea.id}`)).toBeVisible();
  for (const [url, testId] of [[`/ideas/${idea.id}`, 'page-idea'], [`/minds/${unsure.id}`, `mind-${unsure.id}`], ['/u/gia_huy', 'page-profile'], ['/symbols/BTCUSDT/community', 'symbol-community'], ['/', 'home-ideas'], [`/minds/${spam.id}`, 'page-not-found']] as const) {
    await page.goto(url);
    await expect(page.getByTestId(testId)).toBeVisible();
  } // prettier-ignore
  expect(await requests()).toBe(2);

  // The author of the blocked mind was told once, and still sees it.
  const { items } = await author.ok<{ items: { type: string; payload: object }[] }>('GET', '/notifications');
  expect(items.map(({ type, payload }) => ({ type, payload }))).toEqual([{ type: 'COMMUNITY_MODERATION', payload: { target: { type: 'mind', id: spam.id, symbol: 'BTCUSDT' }, excerpt: 'Nhận quà miễn phí [[block]]', status: 'hidden' } }]);
  expect(await author.ok('GET', `/minds/${spam.id}`)).toMatchObject({ status: 'hidden' });

  // The admin queue has both: the hidden one with its category, the unsure one still public.
  const admin = await newVisitor(browser);
  const boss = await signUp(admin, 'Quan Tri');
  await setRole(request, boss.email, 'admin');
  await admin.goto('/me/moderation');
  const queue = admin.locator('[data-testid^="queue-mind-"], [data-testid^="queue-idea-"]');
  await expect(queue).toHaveCount(2);
  const [blocked, review] = [admin.getByTestId(`queue-mind-${spam.id}`), admin.getByTestId(`queue-mind-${unsure.id}`)];
  await expect(blocked.getByTestId('status-badge')).toHaveText('Đang ẩn');
  await expect(blocked.getByTestId('queue-hidden-by')).toHaveText('AI ẩn');
  await expect(blocked.getByTestId('queue-ai')).toHaveText('AI: vi phạm · Spam');
  await expect(review.getByTestId('status-badge')).toHaveText('Đã đăng');
  await expect(review.getByTestId('queue-ai')).toHaveText('AI: cần xem lại · Khác');
  await review.getByTestId('queue-restore').click(); // "keep"
  await expect(queue).toHaveCount(1);
  await admin.context().close();

  // An edit sends that text alone, once.
  await author.ok('PATCH', `/minds/${minds[5]!.id}`, { body: 'Nội dung đã sửa' });
  await moderate();
  await moderate();
  const after = await aiCalls(request);
  expect(after.counts.moderate).toBe(3);
  expect(JSON.parse(after.payloads.at(-1)!.input)).toEqual([{ id: 1, text: 'Nội dung đã sửa' }]);

  // AI off: new content is published as usual and waits.
  await setAiEnabled(request, false);
  const me = await signUp(page, 'Khach Moi');
  await page.goto('/minds');
  await expect(page.getByTestId('page-minds')).toBeVisible();
  await page.getByTestId('field-mind').fill('Đăng khi AI tắt [[block]]');
  await page.getByTestId('chip-mind-coin-button').click();
  await page.getByTestId('chip-mind-coin-search').fill('bitcoin');
  await page.getByTestId('chip-mind-coin-option-BTCUSDT').click();
  await page.getByTestId('submit-mind').click();
  await expect(page.getByTestId('mind-body').first()).toHaveText('Đăng khi AI tắt [[block]]');
  await moderate();
  await page.reload();
  await expect(page.getByTestId('mind-body').first()).toHaveText('Đăng khi AI tắt [[block]]');
  const waiting = await withDb((db) => db.mind.findFirstOrThrow({ where: { author: { username: me.username } }, select: { status: true, modStatus: true, modAttempts: true } }));
  expect(waiting).toEqual({ status: 'PUBLISHED', modStatus: 'PENDING', modAttempts: 0 });
  expect(await requests()).toBe(3);

  // Coin translation has the budget 0 by default: the job calls nothing and the AI does not count as used up.
  await setAiEnabled(request, true);
  await runJob(request, 'ai-coin-translate');
  expect((await aiCalls(request)).counts['coin-translate']).toBe(0);
  expect((await api<{ sources: { llm: { status: string } } }>(request, '/health')).sources.llm.status).not.toBe('budget_exhausted');
  await author.close();
});
