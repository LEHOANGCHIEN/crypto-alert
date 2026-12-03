import { test, expect, type APIRequestContext } from '@playwright/test';
import { api, runJob } from '../../helpers/markets';
import { minutesAgo, newsRows, rowIds, setFeed, type FeedItem } from '../../helpers/news';
import { resetApp } from '../../helpers/reset';

test.beforeEach(async ({ request }) => resetApp(request));

type List = { items: { id: number; title: string; url: string; source: string; sourceSummary: string }[] };
const list = async (request: APIRequestContext) => (await api<List>(request, '/news?limit=50')).items;
const item = (title: string, link: string, age: number, description = 'Short text.'): FeedItem => ({ title, link, description, publishedAt: minutesAgo(age) });
const DAY = 24 * 60;

test('AC-NEWS-04 ingest rules', async ({ page, request }) => {
  // The fixtures: 48 rows; the second run adds and changes nothing.
  await runJob(request, 'news-ingest');
  const before = await list(request);
  expect(before).toHaveLength(48);
  await runJob(request, 'news-ingest');
  expect(await list(request)).toEqual(before);

  // Our own feeds: duplicates, an old item and an item full of HTML.
  await resetApp(request);
  await setFeed(request, 'coindesk', [
    item('First headline of the day', 'https://www.coindesk.com/a?id=1', 30),
    item('The same article with tracking', 'https://www.coindesk.com/a?id=1&utm_source=rss&utm_medium=feed', 20),
    item('Too old to be news', 'https://www.coindesk.com/old', 31 * DAY),
    item('Attack <script>window.hacked = 1</script> in the <b>title</b>', 'https://www.coindesk.com/html', 10, '<p>Before <img src="x" onerror="window.hacked = 1"> after &lt;script&gt;window.hacked = 1&lt;/script&gt;</p>'),
  ]);
  await setFeed(request, 'decrypt', [
    item('FIRST headline of the day!', 'https://decrypt.co/copy', 60), // same headline, another publisher, < 24 h
    item('First headline of the day', 'https://decrypt.co/two-days-ago', 2 * DAY), // > 24 h apart: a new story
  ]);
  await setFeed(request, 'theblock', [], 'HTTP_503');
  await runJob(request, 'news-ingest');
  const stored = await list(request);
  expect(stored.map((i) => i.url)).toEqual(['https://www.coindesk.com/html', 'https://www.coindesk.com/a?id=1', 'https://decrypt.co/two-days-ago']);

  // The failing feed did not stop the others and is named in /health; the app itself stays healthy.
  const health = await api<{ status: string; sources: { news: { status: string; lastErrorCode: string | null } } }>(request, '/health');
  expect(health.status).toBe('ok');
  expect(health.sources.news.lastErrorCode).toBe('theblock:HTTP_503');

  // HTML of a feed is stored and shown as plain text; nothing of it becomes an element or runs.
  const html = stored[0];
  expect(html.title).toBe('Attack in the title');
  expect(html.sourceSummary).toBe('Before after <script>window.hacked = 1</script>');
  for (const path of ['/news', `/news/${html.id}`]) {
    await page.goto(path);
    await expect(page.getByTestId('news-headline').first()).toHaveText('Attack in the title');
    await expect(page.getByTestId(path === '/news' ? 'news-summary-text' : 'news-source-summary').first()).toHaveText(html.sourceSummary);
    await expect(page.locator('main script, main img')).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { hacked?: number }).hacked)).toBeUndefined();
  }
  await page.goto('/news');
  expect(await rowIds(page, 3)).toEqual(stored.map((i) => i.id));

  // The feed works again: the error is gone and its items arrive.
  await setFeed(request, 'theblock', [item('The Block is back', 'https://www.theblock.co/back', 5)]);
  await runJob(request, 'news-ingest');
  expect((await api<typeof health>(request, '/health')).sources.news).toMatchObject({ status: 'ok', lastErrorCode: null });
  await page.reload();
  await expect(newsRows(page)).toHaveCount(4);
  await expect(page.getByTestId('news-headline').first()).toHaveText('The Block is back');
});
