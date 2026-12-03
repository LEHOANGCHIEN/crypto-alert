import { test, expect } from '@playwright/test';
import { aiCalls } from '../../helpers/ai';
import { api, runJob, waitLive } from '../../helpers/markets';
import { FIXTURES, newsRows, prepareNews, setFeed } from '../../helpers/news';
import { resetApp } from '../../helpers/reset';

type Item = { id: number; title: string; titleVi: string | null; summaryVi: string | null; summaryEn: string | null; sourceSummary: string; url: string; publishedAt: string; source: string };
type List = { items: Item[] };

test.beforeEach(async ({ request }) => resetApp(request));

test('AC-AI-01 every AI output is produced once', async ({ page, request }) => {
  // 48 articles, at most 5 per request: 20 + 20 + 8 per run = 4 + 4 + 2 requests; every text is embedded once.
  await prepareNews(request);
  const n = FIXTURES.length;
  const produced = { 'news-enrich': Math.ceil(n / 5), 'coin-translate': 0, embed: n };
  expect((await aiCalls(request)).counts).toEqual(produced);
  const before = (await api<List>(request, '/news?limit=50')).items;
  expect(before.filter((i) => i.titleVi !== null)).toHaveLength(n);

  // Running the jobs again finds nothing to do.
  for (const job of ['news-ingest', 'ai-news-enrich', 'ai-embed']) await runJob(request, job);
  expect((await aiCalls(request)).counts).toEqual(produced);

  // Ten page views: no call.
  const articles = before.slice(0, 3).map((i) => `/news/${i.id}`);
  const views = ['/news', ...articles, '/symbols/BTCUSDT', '/', '/news', '/symbols/BTCUSDT', '/', '/'];
  expect(views).toHaveLength(10);
  for (const path of views) {
    await page.goto(path);
    if (path.startsWith('/symbols')) await waitLive(page, 'coin-page');
    if (path.startsWith('/news/')) await expect(page.getByTestId('news-ai-summary')).toBeVisible();
    else await expect(newsRows(page).first().getByTestId('news-ai-label')).toBeVisible();
  }
  expect((await aiCalls(request)).counts).toEqual(produced);

  // One summary changes in its feed: only that article is sent again, once.
  const changed = before.find((i) => i.source === 'decrypt')!;
  await setFeed(request, 'decrypt', [{ title: changed.title, link: changed.url, description: 'The publisher rewrote this summary.', publishedAt: changed.publishedAt }]);
  for (const job of ['news-ingest', 'ai-news-enrich', 'ai-embed']) await runJob(request, job);
  const { counts, payloads } = await aiCalls(request);
  expect(counts).toEqual({ ...produced, 'news-enrich': produced['news-enrich'] + 1, embed: n + 1 });
  expect(payloads.slice(-2)).toEqual([
    { task: 'news-enrich', input: JSON.stringify([{ id: changed.id, title: changed.title, summary: 'The publisher rewrote this summary.' }]) },
    { task: 'embed', input: `${changed.title}\nThe publisher rewrote this summary.` },
  ]);
  const after = (await api<List>(request, '/news?limit=50')).items;
  expect(after.filter((i) => i.id !== changed.id)).toEqual(before.filter((i) => i.id !== changed.id));
  await page.goto(`/news/${changed.id}`);
  await expect(page.getByTestId('news-source-summary')).toHaveText('The publisher rewrote this summary.');
  await expect(page.getByTestId('news-ai-summary')).toHaveText('[vi] The publisher rewrote this summary.');
});
