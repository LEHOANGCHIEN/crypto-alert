import { expect, test, type Page } from '@playwright/test';
import { ApiUser, errorCode, ideaForm, ideaIds, publishIdea, storeIdeas, withDb } from '../../helpers/community';
import { resetApp } from '../../helpers/reset';

test.beforeEach(async ({ request }) => resetApp(request));

const STATES = ['HIDDEN', 'REMOVED', 'DELETED'] as const;

test('AC-COMM-11 limits, hidden content and search', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const author = await ApiUser.create('Minh Chau');
  const ideas: number[] = [];
  for (let i = 1; i <= 5; i++) ideas.push((await publishIdea(author, { title: `Ý tưởng công khai số ${i}` })).id);
  const sixth = await author.send('POST', '/ideas', ideaForm({ title: 'Ý tưởng thứ sáu trong một giờ' }));
  const wait = Number(sixth.headers()['retry-after']);
  expect(await errorCode(sixth, 429)).toBe('RATE_LIMITED');
  expect(wait).toBeGreaterThan(0);
  expect(wait).toBeLessThanOrEqual(3600);

  // One idea, mind and comment in every state that is not public, all with the word "bimat" and many likes.
  const hidden = await storeIdeas(author.me.username, STATES.map((status) => ({ title: `Ý tưởng bimat ${status}`, status, likes: [5, 5, 5] }))); // prettier-ignore
  const mind = await author.ok<{ id: number }>('POST', '/minds', { symbol: 'BTCUSDT', body: 'Một suy nghĩ công khai' });
  await author.ok('POST', `/ideas/${ideas[0]}/comments`, { body: 'Bình luận công khai' });
  await withDb(async (db) => {
    const { id: authorId } = await db.user.findUniqueOrThrow({ where: { username: author.me.username } });
    const row = (status: (typeof STATES)[number]) => ({ authorId, status, body: `Nội dung bimat ${status}`, contentHash: 'x'.repeat(64) });
    await db.mind.createMany({ data: STATES.map((s) => ({ ...row(s), symbol: 'BTCUSDT' })) });
    await db.comment.createMany({ data: STATES.map((s) => ({ ...row(s), ideaId: ideas[0]! })) });
  });

  // A guest: every place shows the public items and nothing else.
  const newest = [...ideas].reverse();
  const expectIdeas = async (scope: Page | ReturnType<Page['getByTestId']>, ids: number[]) => {
    await expect.poll(async () => (await ideaIds(scope)).sort((a, b) => b - a)).toEqual(ids);
    await expect(page.getByText('bimat')).toHaveCount(0);
  };
  await page.goto('/ideas?sort=popular');
  await expect(page).toHaveURL(/\/ideas\?sort=popular$/);
  await expect(page.getByTestId('feed-tab-popular')).toHaveAttribute('aria-selected', 'true');
  await expectIdeas(page, newest);
  await page.goto('/ideas?coin=BTCUSDT');
  await expect(page).toHaveURL(/\/ideas\?coin=BTCUSDT$/);
  await expect(page.getByTestId('chip-coin')).toContainText('BTC');
  await expectIdeas(page, newest);
  for (const url of ['/ideas', '/symbols/BTCUSDT/community', '/u/minh_chau']) {
    await page.goto(url);
    await expectIdeas(page, newest);
  }
  await expect(page.getByTestId('profile-count-ideas')).toHaveText('5');
  await page.goto('/');
  await expectIdeas(page.getByTestId('home-ideas'), newest);
  await page.goto('/symbols/BTCUSDT');
  await expectIdeas(page.getByTestId('symbol-ideas'), newest.slice(0, 3));
  for (const url of ['/minds', '/symbols/BTCUSDT/community?view=minds', '/u/minh_chau/minds']) {
    await page.goto(url);
    await expect(page.getByTestId(`mind-${mind.id}`)).toBeVisible();
    await expect(page.getByTestId('mind-body')).toHaveText(['Một suy nghĩ công khai']);
  }
  await page.goto(`/ideas/${ideas[0]}`);
  await expect(page.getByTestId('comment-body')).toHaveText(['Bình luận công khai']);
  await expect(page.getByTestId('comments-title')).toHaveText('Bình luận (1)');

  // Pages and images of the others do not exist for a guest; the author still has the hidden and the removed one.
  for (const id of hidden) {
    expect(await errorCode(await request.get(`/api/v1/ideas/${id}`), 404)).toBe('IDEA_NOT_FOUND');
    expect(await errorCode(await request.get(`/api/v1/ideas/${id}/image`), 404)).toBe('IDEA_NOT_FOUND');
  }
  expect(await Promise.all(hidden.map(async (id) => (await author.send('GET', `/ideas/${id}/image`)).status()))).toEqual([200, 200, 404]);
  await page.goto(`/ideas/${hidden[0]}`);
  await expect(page.getByTestId('page-not-found')).toBeVisible();

  // Ctrl+K: ideas by title, people by the beginning of the username, never anything hidden.
  await page.keyboard.press('Control+k');
  const input = page.getByTestId('search-input');
  await input.fill('công khai số 3');
  await expect(page.getByTestId(`search-result-idea-${ideas[2]}`)).toContainText('Ý tưởng công khai số 3');
  const answered = page.waitForResponse((r) => r.url().includes('/community/search?') && r.url().includes('bimat'));
  await input.fill('bimat');
  expect(((await (await answered).json()) as { data: unknown }).data).toEqual({ ideas: [], users: [] });
  await expect(page.getByTestId('search-empty')).toBeVisible();
  await input.fill('minh_c');
  await page.getByTestId('search-result-user-minh_chau').click();
  await expect(page.getByTestId('profile-username')).toHaveText('@minh_chau');
  await author.close();
});
