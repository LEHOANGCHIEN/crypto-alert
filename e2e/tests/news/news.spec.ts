import { test, expect, type Page } from '@playwright/test';
import { aiCalls } from '../../helpers/ai';
import { loginViaUi } from '../../helpers/auth';
import { setLanguage } from '../../helpers/lang';
import { api, vi } from '../../helpers/markets';
import { FEEDS, FIXTURES, newsRows, prepareNews, rowIds, SIMILAR, SIMILAR_QUERY, type FeedId } from '../../helpers/news';
import { expectNoSiteOverflow } from '../../helpers/overflow';
import { resetApp } from '../../helpers/reset';

type Item = { id: number; source: string; title: string; titleVi: string; summaryVi: string; summaryEn: string; sentiment: 'positive' | 'neutral' | 'negative'; coins: { symbol: string }[]; publishedAt: string; url: string; sourceSummary: string };
type List = { items: Item[]; nextCursor: string | null; searchMode: string };

const SENTIMENT = { positive: 'Tích cực', neutral: 'Trung lập', negative: 'Tiêu cực' } as const;
const AI_NOTE = 'Tóm tắt tự động bằng AI, có thể chưa chính xác';

test.beforeEach(async ({ page, request }) => {
  await resetApp(request);
  await prepareNews(request);
  await page.setViewportSize({ width: 1440, height: 900 });
});

test('AC-NEWS-01 news list with AI summaries and paging', async ({ page, request }) => {
  await page.goto('/news');
  await expect(page.getByTestId('news-title')).toHaveText('Tin tức');
  const first = await rowIds(page, 20);
  const items = (await api<List>(request, '/news?limit=20')).items;
  expect(first).toEqual(items.map((i) => i.id));
  expect(items.map((i) => i.title)).toEqual(FIXTURES.slice(0, 20).map((f) => f.title)); // newest first

  for (const [i, fixture] of FIXTURES.slice(0, 20).entries()) {
    const row = newsRows(page).nth(i);
    await expect(row.getByTestId('news-source')).toHaveText(FEEDS[fixture.source as FeedId]);
    await expect(row.getByTestId('news-time')).toHaveText(/^\d+ (phút|giờ) trước$/);
    await expect(row.getByTestId('news-headline')).toHaveText(`[vi] ${fixture.title}`);
    await expect(row.getByTestId('news-headline')).toHaveAttribute('href', `/news/${items[i].id}`);
    await expect(row.getByTestId('news-original-title')).toHaveText(fixture.title);
    await expect(row.getByTestId('news-summary-text')).toHaveText(items[i].summaryVi);
    await expect(row.getByTestId('news-summary-text')).toHaveText(/^\[vi\] /);
    await expect(row.getByTestId('news-ai-label')).toHaveText('AI');
    await expect(row.getByTestId('news-ai-label')).toHaveAttribute('title', AI_NOTE);
    const badge = row.getByTestId('news-sentiment');
    await expect(badge).toHaveText(SENTIMENT[items[i].sentiment]);
    expect(await badge.getAttribute('class')).not.toMatch(/\b(?:text|bg|border)-(?:up|down)/);
    const chips = row.locator('[data-testid^="news-coin-"]');
    await expect(chips).toHaveCount(items[i].coins.length);
    for (const [k, coin] of items[i].coins.entries()) await expect(chips.nth(k)).toHaveAttribute('href', `/symbols/${coin.symbol}`);
  }
  expect(items.some((i) => i.coins.length === 2)).toBe(true);

  // The source · time line and the original title are 14 px at the default font size (owner ruling at the design gate).
  for (const id of ['news-source', 'news-time', 'news-original-title'])
    expect(await page.getByTestId(id).first().evaluate((e) => getComputedStyle(e).fontSize), id).toBe('14px');

  // The rendered badge colours are the same neutral ones for every sentiment, and never the up / down colours.
  const colours = await page.getByTestId('news-sentiment').evaluateAll((els) => {
    const of = (name: string) => {
      const probe = document.createElement('i');
      probe.style.color = `var(${name})`;
      document.body.append(probe);
      const c = getComputedStyle(probe).color;
      probe.remove();
      return c;
    };
    return { badges: [...new Set(els.map((e) => [getComputedStyle(e).color, getComputedStyle(e).borderTopColor, getComputedStyle(e).backgroundColor].join('|')))], up: of('--color-up'), down: of('--color-down') };
  });
  expect(new Set(items.map((i) => i.sentiment)).size).toBe(3);
  expect(colours.badges).toHaveLength(1);
  expect(colours.badges[0]).not.toContain(colours.up);
  expect(colours.badges[0]).not.toContain(colours.down);

  // "Xem thêm": the next 20, no repeated id.
  await expect(page.getByTestId('news-load-more')).toHaveText('Xem thêm');
  await page.getByTestId('news-load-more').click();
  const both = await rowIds(page, 40);
  expect(both.slice(0, 20)).toEqual(first);
  expect(new Set(both).size).toBe(40);
  await page.getByTestId('news-load-more').click();
  expect(new Set(await rowIds(page, 48)).size).toBe(48);
  await expect(page.getByTestId('news-load-more')).toHaveCount(0);

  // English: the original titles and the English summaries.
  await setLanguage(page, 'en');
  const top = newsRows(page).first();
  await expect(top.getByTestId('news-headline')).toHaveText(FIXTURES[0].title);
  await expect(page.getByTestId('news-original-title')).toHaveCount(0);
  await expect(top.getByTestId('news-summary-text')).toHaveText(items[0].summaryEn);
  await expect(top.getByTestId('news-summary-text')).toHaveText(/^\[en\] /);
  await expect(top.getByTestId('news-time')).toHaveText(/^\d+ minutes ago$/);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/news');
  await rowIds(page, 20);
  await expectNoSiteOverflow(page, '/news');
  for (const chip of ['coin', 'sentiment', 'source']) {
    await page.getByTestId(`chip-${chip}-button`).click();
    await expect(page.getByTestId(`chip-${chip}-menu`)).toBeVisible();
    await expectNoSiteOverflow(page, `${chip} menu`);
    await page.keyboard.press('Escape');
  }
  await page.goto(`/news/${first[0]}`);
  await expect(page.getByTestId('news-read-original')).toBeVisible();
  await expectNoSiteOverflow(page, '/news/:id');
});

test('AC-NEWS-02 filters and search', async ({ page, request }) => {
  const all = (await api<List>(request, '/news?limit=50')).items;
  expect(all).toHaveLength(48);
  const search = (path: string) => new URL(page.url()).pathname + new URL(page.url()).search === path;
  /** Every loaded row matches and the first page is complete. */
  const expectRows = (expected: Item[]) =>
    expect
      .poll(() => newsRows(page).evaluateAll((els) => els.map((e) => Number((e.getAttribute('data-testid') ?? '').replace('news-item-', '')))))
      .toEqual(expected.slice(0, 20).map((i) => i.id));
  const bitcoin = all.filter((i) => i.coins.some((c) => c.symbol === 'BTCUSDT'));
  const negative = all.filter((i) => i.sentiment === 'negative');
  const decrypt = all.filter((i) => i.source === 'decrypt');
  for (const part of [bitcoin, negative, decrypt]) expect(part.length > 0 && part.length < 48).toBe(true);

  // Coin: a searchable select.
  await page.goto('/news');
  await expect(page.getByTestId('page-news')).toBeVisible();
  await expectRows(all);
  await page.getByTestId('chip-coin-button').click();
  await page.getByTestId('chip-coin-search').fill('bitcoin');
  await page.getByTestId('chip-coin-option-BTCUSDT').click();
  await expect.poll(() => search('/news?coin=BTCUSDT')).toBe(true);
  await expectRows(bitcoin);
  await expect(page.getByTestId('news-coin-BTCUSDT')).toHaveCount(20);
  await expect(page.getByTestId('chip-coin-button')).toHaveText('Coin: BTC');
  await page.reload();
  await expectRows(bitcoin);
  await expect(page.getByTestId('chip-coin')).toHaveAttribute('data-active', 'true');

  // Sentiment, then source on top of it; Back restores each step.
  await page.getByTestId('chip-coin-remove').click();
  await expect.poll(() => search('/news')).toBe(true);
  await page.getByTestId('chip-sentiment-button').click();
  await page.getByTestId('chip-sentiment-option-negative').click();
  await expect.poll(() => search('/news?sentiment=negative')).toBe(true);
  await expectRows(negative);
  for (const text of await page.getByTestId('news-sentiment').allTextContents()) expect(text).toBe('Tiêu cực');
  await page.getByTestId('chip-source-button').click();
  await page.getByTestId('chip-source-option-decrypt').click();
  await expect.poll(() => search('/news?sentiment=negative&source=decrypt')).toBe(true);
  await expectRows(negative.filter((i) => i.source === 'decrypt'));
  await page.getByTestId('chip-sentiment-remove').click();
  await expect.poll(() => search('/news?source=decrypt')).toBe(true);
  await expectRows(decrypt);
  for (const text of await page.getByTestId('news-source').allTextContents()) expect(text).toBe('Decrypt');
  await page.goBack();
  await expectRows(negative.filter((i) => i.source === 'decrypt'));
  await page.goBack();
  await expectRows(negative);
  await expect(page.getByTestId('chip-source')).toHaveAttribute('data-active', 'false');

  // Nothing matches: the translated empty state and its way out.
  await page.goto('/news?coin=ADAUSDT&sentiment=negative');
  await expect(page.getByTestId('news-empty')).toContainText('Không có tin nào khớp với bộ lọc.');
  await expect(page.getByTestId('news-clear')).toHaveText('Xoá bộ lọc');
  await page.getByTestId('news-clear').click();
  await expect.poll(() => search('/news')).toBe(true);
  await expectRows(all);

  // Guest search: by keyword, newest first, without any AI call.
  const runSearch = async (q: string): Promise<List> => {
    const answer = page.waitForResponse((r) => r.url().includes('/api/v1/news?q=') && r.ok());
    await page.getByTestId('news-search-input').fill(q);
    await page.getByTestId('news-search-input').press('Enter');
    return ((await (await answer).json()) as { data: List }).data;
  };
  const embeds = async () => (await aiCalls(request)).counts.embed;
  const before = await embeds();
  expect((await runSearch('firedancer SOLANA')).searchMode).toBe('keyword');
  await expect(page.getByTestId('news-search-mode')).toHaveAttribute('data-mode', 'keyword');
  await expectRows(all.filter((i) => SIMILAR.slice(0, 4).includes(i.title)));
  expect(await embeds()).toBe(before);

  // Logged in: by meaning, in the fixture's order.
  await loginViaUi(page);
  await page.goto('/news');
  await expectRows(all);
  expect((await runSearch(SIMILAR_QUERY)).searchMode).toBe('semantic');
  await expect(page.getByTestId('news-search-mode')).toHaveAttribute('data-mode', 'semantic');
  for (const [i, title] of SIMILAR.entries()) await expect(page.getByTestId('news-original-title').nth(i)).toHaveText(title);
  expect(await embeds()).toBe(before + 1);

  // The same query again (reload, and typed with other capitals): still semantic, no new call.
  await page.reload();
  await expect(page.getByTestId('news-search-mode')).toHaveAttribute('data-mode', 'semantic');
  await expect(page.getByTestId('news-search-input')).toHaveValue(SIMILAR_QUERY);
  expect((await runSearch(SIMILAR_QUERY.toUpperCase())).searchMode).toBe('semantic');
  await expect(page.getByTestId('news-original-title').first()).toHaveText(SIMILAR[0]);
  expect(await embeds()).toBe(before + 1);
});

test('AC-NEWS-03 article page and related news', async ({ page, request }) => {
  const all = (await api<List>(request, '/news?limit=50')).items;
  const a = all.find((i) => i.title === SIMILAR[0])!;
  const at = Date.parse(a.publishedAt);

  await page.goto('/news');
  await expect(page.getByTestId('page-news')).toBeVisible();
  await page.getByTestId(`news-item-${a.id}`).getByTestId('news-headline').click();
  await expect(page).toHaveURL(new RegExp(`/news/${a.id}$`));
  const article = page.getByTestId('page-news-article');
  await expect(article.locator('h1')).toHaveText(`[vi] ${a.title}`);
  await expect(article.getByTestId('news-original-title')).toHaveText(a.title);
  const crumbs = article.getByTestId('breadcrumb');
  await expect(crumbs.getByRole('link', { name: 'Tin tức' })).toHaveAttribute('href', '/news');
  await expect(crumbs.locator('[aria-current="page"]')).toHaveText('CoinDesk');
  const meta = article.locator('header');
  await expect(meta.getByTestId('news-source')).toHaveText('CoinDesk');
  await expect(meta.getByTestId('news-time')).toHaveText(`${vi.dateTime(at)} (GMT+7)`);
  await expect(article.getByRole('heading', { name: 'Tóm tắt từ nguồn' })).toBeVisible();
  await expect(article.getByTestId('news-source-summary')).toHaveText(FIXTURES.find((f) => f.title === a.title)!.summary);
  await expect(article.getByRole('heading', { name: 'Tóm tắt AI' })).toBeVisible();
  await expect(article.getByTestId('news-ai-summary')).toHaveText(a.summaryVi);
  await expect(article.getByTestId('news-ai-note')).toHaveText(AI_NOTE);
  await expect(article.getByTestId('news-coin-SOLUSDT')).toHaveAttribute('href', '/symbols/SOLUSDT');

  const original = article.getByTestId('news-read-original');
  await expect(original).toHaveText('Đọc bài gốc ↗');
  await expect(original).toHaveAttribute('href', a.url);
  await expect(original).toHaveAttribute('target', '_blank');
  expect((await original.getAttribute('rel'))!.split(' ').sort()).toEqual(['nofollow', 'noopener', 'noreferrer']);

  // Related: the five nearest, in the fixture's order, never the article itself.
  const related = article.getByTestId('news-related');
  await expect(related.locator('h2')).toHaveText('Tin liên quan');
  await expect(related.getByTestId('news-headline')).toHaveText([...SIMILAR.slice(1), 'BNB Chain halves its block time again'].map((t) => `[vi] ${t}`));
  expect(await rowIds(related, 5)).not.toContain(a.id);

  // Time in the user's timezone.
  await page.goto('/settings');
  await expect(page.getByTestId('page-settings')).toBeVisible();
  await page.getByTestId('settings-timezone').selectOption('UTC');
  await page.goto(`/news/${a.id}`);
  await expect(page.locator('header').getByTestId('news-time')).toHaveText(`${utc(at)} (GMT+0)`);

  // A related headline opens that article at the top of the page.
  const nextId = (await rowIds(page.getByTestId('news-related'), 5))[0];
  await page.getByTestId('news-related').getByTestId('news-headline').first().click();
  await expect(page).toHaveURL(new RegExp(`/news/${nextId}$`));
  await expect(page.locator('h1')).toHaveText(`[vi] ${SIMILAR[1]}`);
  await expect(page.locator('h1')).toBeInViewport();

  await expectNotFound(page, '/news/999999');
  await expectNotFound(page, '/news/abc');
});

async function expectNotFound(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.getByTestId('page-not-found'), path).toBeVisible();
}

/** epoch ms → "dd/MM/yyyy HH:mm" in UTC. */
function utc(ms: number): string {
  const [date, time] = new Date(ms).toISOString().split('T');
  return `${date.split('-').reverse().join('/')} ${time.slice(0, 5)}`;
}
