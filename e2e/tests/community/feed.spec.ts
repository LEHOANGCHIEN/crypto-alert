import { expect, test } from '@playwright/test';
import { ApiUser, ideaIds, newVisitor, signUp, storeIdeas } from '../../helpers/community';
import { expectNoSiteOverflow } from '../../helpers/overflow';
import { resetApp } from '../../helpers/reset';

test.beforeEach(async ({ request }) => resetApp(request));

const DAY = 24 * 60;

test('AC-COMM-04 ideas feed, tabs, filter and sections', async ({ page, browser }) => {
  const lan = await ApiUser.create('Lan Pham');
  const quang = await ApiUser.create('Quang Huy');
  // 25 recent ideas, one per minute (every fifth about ETH), and an old one with many likes. Only likes of the last 7 days count.
  const likes: Record<number, number[]> = { 20: [10, 20, 30, 40], 10: [10, 20, DAY], 3: [5, 6], 1: [8 * DAY, 8 * DAY, 8 * DAY, 8 * DAY, 8 * DAY] };
  const byLan = await storeIdeas('lan_pham', Array.from({ length: 24 }, (_, i) => ({ title: `Nhận định thị trường số ${i}`, symbol: i % 5 === 4 ? 'ETHUSDT' : 'BTCUSDT', minutesAgo: i + 1, likes: likes[i] })));
  const [byQuang] = await storeIdeas('quang_huy', [{ title: 'Một góc nhìn khác về BTC', minutesAgo: 60, direction: 'SHORT' }]);
  const [old] = await storeIdeas('lan_pham', [{ title: 'Ý tưởng đã hơn một tháng', minutesAgo: 40 * DAY, likes: [1, 2, 3, 4, 5] }]);
  const latest = [...byLan, byQuang!, old!];
  const popular = [byLan[20]!, byLan[10]!, byLan[3]!, ...latest.filter((id) => ![byLan[20], byLan[10], byLan[3], old].includes(id))];

  // Guest: latest first, 20 per page, no "Following"; "Load more" appends the rest without repeating one.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ideas');
  await expect(page.getByTestId('idea-grid')).toBeVisible();
  await expect(page.getByTestId('feed-tab-latest')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('feed-tab-following')).toHaveCount(0);
  expect(await ideaIds(page)).toEqual(latest.slice(0, 20));
  // An idea published in between moves the list, but nothing is shown twice.
  const [fresh] = await storeIdeas('quang_huy', [{ title: 'Ý tưởng mới đăng xen vào' }]);
  await page.getByTestId('community-load-more').click();
  await expect.poll(() => ideaIds(page)).toEqual(latest);
  await expect(page.getByTestId('community-load-more')).toHaveCount(0);

  // Fields of a card: snapshot 16:9 (lazy, alt = title), title, pair, direction in price colours, author, time, counts.
  const card = page.getByTestId(`idea-card-${byLan[20]}`);
  await expect(card.getByTestId('idea-card-title')).toHaveText('Nhận định thị trường số 20');
  await expect(card.getByTestId('idea-card-title')).toHaveAttribute('href', `/ideas/${byLan[20]}`);
  const image = card.getByTestId('idea-image');
  await expect(image).toHaveAttribute('loading', 'lazy');
  await expect(image).toHaveAttribute('alt', /Nhận định thị trường số 20/);
  const box = (await image.boundingBox())!;
  expect(box.width / box.height).toBeCloseTo(16 / 9, 1);
  await expect(card.getByTestId('community-symbol')).toHaveText('BTCUSDT');
  await expect(card.getByTestId('idea-direction')).toHaveText('Long');
  await expect(card.getByTestId('idea-direction')).toHaveClass(/text-up/);
  await expect(page.getByTestId(`idea-card-${byQuang}`).getByTestId('idea-direction')).toHaveClass(/text-down/);
  await expect(card.getByTestId('author-link')).toHaveText('Lan Pham');
  await expect(card.getByTestId('author-link')).toHaveAttribute('href', '/u/lan_pham');
  await expect(card.locator('time')).toHaveText('21 phút trước');
  await expect(card.getByTestId('idea-card-likes')).toHaveText('4');
  await expect(card.getByTestId('idea-card-comments')).toHaveText('0');
  // Three columns from 1280 px, two from 768 px.
  const columns = () => page.locator('[data-testid^="idea-card-"]:has(> a)').evaluateAll((els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().left))).size);
  expect(await columns()).toBe(3);
  await page.setViewportSize({ width: 800, height: 900 });
  await expect.poll(columns).toBe(2);
  await page.setViewportSize({ width: 1440, height: 900 });

  // Popular: likes of the last 7 days, then newest; the 40-day-old idea is not in it. Tab and coin live in the URL.
  const withFresh = [...popular.slice(0, 3), fresh!, ...popular.slice(3)];
  await page.getByTestId('feed-tab-popular').click();
  await expect(page).toHaveURL(/\/ideas\?sort=popular$/);
  await expect.poll(() => ideaIds(page)).toEqual(withFresh.slice(0, 20));
  await page.getByTestId('community-load-more').click();
  await expect.poll(() => ideaIds(page)).toEqual(withFresh);
  await page.getByTestId('chip-coin-button').click();
  await page.getByTestId('chip-coin-option-ETHUSDT').click();
  await expect(page).toHaveURL(/\/ideas\?sort=popular&coin=ETHUSDT$/);
  const eth = byLan.filter((_, i) => i % 5 === 4);
  await expect.poll(() => ideaIds(page)).toEqual(eth);
  await page.reload();
  await expect(page.getByTestId('feed-tab-popular')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('chip-coin')).toContainText('ETH');
  await expect.poll(() => ideaIds(page)).toEqual(eth);
  await page.goBack();
  await expect(page).toHaveURL(/\/ideas\?sort=popular$/);
  await expect(page.getByTestId('chip-coin')).toHaveText('Tất cả coin');
  await expect.poll(async () => (await ideaIds(page)).slice(0, 4)).toEqual(withFresh.slice(0, 4));

  // Home: the 6 most popular. Symbol page: only ideas about that pair, 3 on the overview, all of them in the tab.
  await page.goto('/');
  const home = page.getByTestId('home-ideas');
  await expect(home.locator('h2')).toContainText('Ý tưởng cộng đồng');
  await expect.poll(() => ideaIds(home)).toEqual(withFresh.slice(0, 6));
  await expect(page.getByTestId('home-ideas-all')).toHaveAttribute('href', '/ideas');
  await page.goto('/symbols/ETHUSDT');
  const section = page.getByTestId('symbol-ideas');
  await expect.poll(() => ideaIds(section)).toEqual(eth.slice(0, 3));
  await page.goto('/symbols/BTCUSDT');
  const btc = [fresh!, ...latest.filter((id) => !eth.includes(id))];
  await expect.poll(() => ideaIds(section)).toEqual(btc.slice(0, 3));
  await page.getByTestId('symbol-ideas-all').click();
  await expect(page).toHaveURL(/\/symbols\/BTCUSDT\/community$/);
  const tab = page.getByTestId('symbol-community');
  await expect.poll(() => ideaIds(tab)).toEqual(btc.slice(0, 20));
  await tab.getByTestId('community-load-more').click();
  await expect.poll(() => ideaIds(tab)).toEqual(btc);

  // Logged in: "Following" shows only followed authors.
  const visitor = await newVisitor(browser);
  await signUp(visitor, 'Minh Le');
  await visitor.goto('/ideas?sort=following');
  await expect(visitor.getByTestId('ideas-empty').getByRole('status')).toHaveText('Những người bạn theo dõi chưa đăng ý tưởng nào.');
  await expect(visitor.getByTestId('ideas-empty').getByTestId('ideas-empty-publish')).toHaveText('Đăng ý tưởng');
  await visitor.goto('/u/quang_huy');
  await expect(visitor.getByTestId('page-profile')).toBeVisible();
  await visitor.getByTestId('follow-button').click();
  await expect(visitor.getByTestId('profile-count-followers')).toHaveText('1');
  await visitor.goto('/ideas');
  await expect(visitor.getByTestId('page-ideas')).toBeVisible();
  await visitor.getByTestId('feed-tab-following').click();
  await expect(visitor).toHaveURL(/\/ideas\?sort=following$/);
  await expect.poll(() => ideaIds(visitor)).toEqual([fresh, byQuang]);

  // Phone: one column, the tabs on one row, the coin filter below it, nothing wider than the screen.
  await visitor.setViewportSize({ width: 390, height: 844 });
  for (const path of ['/ideas', '/minds', '/symbols/BTCUSDT/community', '/']) {
    await visitor.goto(path);
    await expect(visitor.getByTestId(path === '/minds' ? 'minds-empty' : `idea-card-${path === '/' ? byLan[20] : fresh}`)).toBeVisible();
    await expectNoSiteOverflow(visitor, path);
  }
  await visitor.goto('/ideas');
  await expect(visitor.getByTestId('feed-tab-following')).toBeVisible();
  const tops = await visitor.getByTestId('feed-tabs').getByRole('tab').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(tops).toEqual([tops[0], tops[0], tops[0]]);
  expect((await visitor.getByTestId('chip-coin').boundingBox())!.y).toBeGreaterThan(tops[0]! + 32);
  await visitor.context().close();
  await lan.close();
  await quang.close();
});
