import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { aiCalls, failNextAi, setAiBudget, setAiEnabled } from '../../helpers/ai';
import { apiAlerts, apiCreateAlert, apiLogin } from '../../helpers/alerts';
import { DEMO, loginViaUi } from '../../helpers/auth';
import { api, runJob, waitLive } from '../../helpers/markets';
import { FIXTURES, minutesAgo, newsRows, prepareNews, setFeed, type FeedItem } from '../../helpers/news';
import { resetApp } from '../../helpers/reset';

type Item = {
  id: number; title: string; titleVi: string | null; summaryVi: string | null; summaryEn: string | null; sentiment: string | null; coins: { symbol: string }[];
  sourceSummary: string; url: string; publishedAt: string; source: string;
};
type List = { items: Item[] };
type LlmHealth = { sources: { llm: { status: string; callsToday: number } } };

const newsItems = async (request: APIRequestContext) => (await api<List>(request, '/news?limit=50')).items;
const llmStatus = async (request: APIRequestContext) => (await api<LlmHealth>(request, '/health')).sources.llm.status;
const requests = async (request: APIRequestContext) => (await aiCalls(request)).counts['news-enrich'];

/** The three feeds hold only these items (all in the first one). */
async function onlyArticles(request: APIRequestContext, items: FeedItem[]): Promise<void> {
  await setFeed(request, 'coindesk', items);
  await setFeed(request, 'decrypt', []);
  await setFeed(request, 'theblock', []);
  await runJob(request, 'news-ingest');
  await runJob(request, 'news-content');
}

/** The article page shows the publisher's words only: no AI text, label, sentiment or translated title. */
async function expectSourceOnly(page: Page, item: Pick<Item, 'id' | 'title' | 'sourceSummary'>): Promise<void> {
  await page.goto(`/news/${item.id}`);
  await expect(page.getByTestId('page-news-article').locator('h1')).toHaveText(item.title);
  await expect(page.getByTestId('news-source-summary')).toHaveText(item.sourceSummary);
  for (const id of ['news-ai-summary', 'news-original-title']) await expect(page.getByTestId(id)).toHaveCount(0);
  await expect(page.locator('header').getByTestId('news-sentiment')).toHaveCount(0);
}

test.beforeEach(async ({ request }) => resetApp(request));

test('AC-AI-01 every AI output is produced once', async ({ page, request }) => {
  // 48 articles, at most 5 per request: 20 + 20 + 8 per run = 4 + 4 + 2 requests; every text is embedded once.
  await prepareNews(request);
  const n = FIXTURES.length;
  const produced = { 'news-enrich': Math.ceil(n / 5), 'coin-translate': 0, moderate: 0, 'news-translate': 0, assistant: 0, 'screener-nl': 0, embed: n };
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

test('AC-AI-03 degradation without AI', async ({ page, request }) => {
  const serverErrors: string[] = [];
  page.on('response', (r) => r.status() >= 500 && serverErrors.push(`${r.status()} ${r.url()}`));

  // AI off: the jobs do nothing and the pages show the publishers' words without any AI label.
  await setAiEnabled(request, false);
  await prepareNews(request);
  expect((await aiCalls(request)).counts).toEqual({ 'news-enrich': 0, 'coin-translate': 0, moderate: 0, 'news-translate': 0, assistant: 0, 'screener-nl': 0, embed: 0 });
  expect(await llmStatus(request)).toBe('unconfigured');
  const plain = await newsItems(request);
  expect(plain).toHaveLength(FIXTURES.length);
  await page.goto('/news');
  await expect(newsRows(page)).toHaveCount(20);
  await expect(page.getByTestId('news-headline')).toHaveText(plain.slice(0, 20).map((i) => i.title));
  await expect(page.getByTestId('news-summary-text')).toHaveText(plain.slice(0, 20).map((i) => i.sourceSummary));
  for (const id of ['news-ai-label', 'news-sentiment', 'news-original-title', 'news-error']) await expect(page.getByTestId(id)).toHaveCount(0);
  await expectSourceOnly(page, plain[0]);
  await expect(page.getByTestId('news-related')).toHaveCount(0);

  // A logged-in search still answers, by keyword.
  await loginViaUi(page);
  await page.goto('/news?q=firedancer');
  await expect(page.getByTestId('news-search-mode')).toHaveAttribute('data-mode', 'keyword');
  await expect(newsRows(page).first()).toBeVisible();
  expect(serverErrors).toEqual([]);

  // Three unusable answers: the article is given up (a fourth run sends nothing) and keeps its source summary.
  await resetApp(request);
  await onlyArticles(request, [{ title: 'Bitcoin miners report steady output', link: 'https://www.coindesk.com/failing', description: 'Miners kept their output stable.', publishedAt: minutesAgo(30) }]);
  await failNextAi(request, 'news-enrich', 3);
  for (const expected of [1, 2, 3, 3]) {
    await runJob(request, 'ai-news-enrich');
    expect(await requests(request)).toBe(expected);
  }
  const [failed] = await newsItems(request);
  expect(failed).toMatchObject({ titleVi: null, summaryVi: null, summaryEn: null, sentiment: null, coins: [] });
  await expectSourceOnly(page, failed);

  // Budget of one request: five articles (the newest) get AI text, the rest wait; /health says why.
  await resetApp(request);
  await runJob(request, 'news-ingest');
  await runJob(request, 'news-content');
  await setAiBudget(request, 'llm:news-enrich', 1);
  await runJob(request, 'ai-news-enrich');
  await runJob(request, 'ai-news-enrich');
  expect(await requests(request)).toBe(1);
  expect(await llmStatus(request)).toBe('budget_exhausted');
  const limited = await newsItems(request);
  expect(limited.map((i) => i.titleVi !== null)).toEqual(limited.map((_, i) => i < 5));
  await page.goto('/news');
  await expect(newsRows(page)).toHaveCount(20);
  await expect(page.getByTestId('news-ai-label')).toHaveCount(5);
  for (const i of [0, 4]) await expect(newsRows(page).nth(i).getByTestId('news-ai-label')).toBeVisible();
  await expect(newsRows(page).nth(5).getByTestId('news-summary-text')).toHaveText(limited[5].sourceSummary);
  expect(serverErrors).toEqual([]);
});

test('AC-AI-04 unsafe answers and personal data', async ({ page, request }) => {
  const article = (name: string): FeedItem => ({ title: `Bitcoin report ${name}`, link: `https://www.coindesk.com/${name}`, description: `Bitcoin text of ${name}.`, publishedAt: minutesAgo(10) });
  /** One new article whose first answer is bad in this way. */
  const answered = async (mode: 'invalid-json' | 'too-long' | 'unknown-coin' | 'html'): Promise<Item> => {
    await resetApp(request);
    await onlyArticles(request, [article(mode)]);
    await failNextAi(request, 'news-enrich', 1, mode);
    await runJob(request, 'ai-news-enrich');
    const items = await newsItems(request);
    expect(items).toHaveLength(1);
    return items[0];
  };

  // Broken JSON and an over-long summary: nothing of the answer is stored or shown. The next good answer is used.
  for (const mode of ['invalid-json', 'too-long'] as const) {
    const item = await answered(mode);
    expect(item, mode).toMatchObject({ titleVi: null, summaryVi: null, summaryEn: null, sentiment: null, coins: [] });
    await expectSourceOnly(page, item);
    await runJob(request, 'ai-news-enrich');
    expect((await newsItems(request))[0].summaryVi).toBe(`[vi] ${item.sourceSummary}`);
  }

  // An unknown coin is dropped, the real one stays.
  const unknown = await answered('unknown-coin');
  expect(unknown.coins.map((c) => c.symbol)).toEqual(['BTCUSDT']);
  await page.goto(`/news/${unknown.id}`);
  await expect(page.locator('[data-testid^="news-coin-"]')).toHaveText(['BTC']);
  await expect(page.getByTestId('page-news-article')).not.toContainText('FAKECOIN');

  // HTML in a summary: no angle bracket is stored, the rest is plain text, nothing runs.
  const html = await answered('html');
  for (const text of [html.summaryVi!, html.summaryEn!]) {
    expect(text).not.toMatch(/[<>]/);
    expect(text).toContain('window.hacked=1');
  }
  for (const [path, id] of [[`/news/${html.id}`, 'news-ai-summary'], ['/news', 'news-summary-text']]) {
    await page.goto(path);
    await expect(page.getByTestId(id)).toHaveText(html.summaryVi!);
    await expect(page.getByTestId(id).locator('*')).toHaveCount(0);
    await expect(page.locator('main script, main img')).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { hacked?: number }).hacked)).toBeUndefined();
  }

  // A logged-in session: an alert with a distinctive price, searches, pages, settings. Only public text reaches the provider.
  await resetApp(request);
  await prepareNews(request);
  const token = await apiLogin(request);
  await apiCreateAlert(request, token, 'BTCUSDT', 'ABOVE', 98765.43);
  expect((await apiAlerts(request, token)).some((a) => a.targetPrice === 98765.43)).toBe(true);
  await loginViaUi(page);
  const queries = ['Ethereum upgrade date', 'stablecoin payments'];
  for (const q of queries) {
    await page.goto('/news');
    await expect(page.getByTestId('page-news')).toBeVisible();
    await page.getByTestId('news-search-input').fill(q);
    await page.getByTestId('news-search-submit').click();
    await expect(page.getByTestId('news-search-mode')).toHaveAttribute('data-mode', 'semantic');
  }
  await newsRows(page).first().getByTestId('news-headline').click();
  await expect(page.getByTestId('news-ai-summary')).toBeVisible();
  await page.goto('/alerts');
  await expect(page.getByTestId('alerts-page')).toBeVisible();
  await page.goto('/settings');
  await expect(page.getByTestId('page-settings')).toBeVisible();
  const saved = page.waitForResponse((r) => r.request().method() === 'PATCH' && r.ok());
  await page.getByTestId('settings-timezone').selectOption('UTC');
  await saved;
  await setAiBudget(request, 'llm:coin-translate', 60); // switched off by default
  for (const job of ['ai-news-enrich', 'ai-embed', 'ai-coin-translate']) await runJob(request, job);

  const { payloads } = await aiCalls(request);
  expect(payloads.length).toBeLessThan(50); // nothing was pushed out of the record
  const sent = JSON.stringify(payloads);
  for (const secret of [DEMO.email, DEMO.displayName, DEMO.password, token, '98765', 'alert', 'userId']) expect(sent.toLowerCase(), secret).not.toContain(secret.toLowerCase());
  // Every payload is exactly public text: feed headlines + summaries, coin descriptions, or the search text alone (so no user id either).
  const feed = new Map((await newsItems(request)).map((i) => [i.title, i.sourceSummary])); // what anyone can read in `GET /news`
  expect(feed.size).toBe(FIXTURES.length);
  const texts = payloads.filter((p) => p.task === 'embed').flatMap((p) => p.input.split('\n\n'));
  expect(texts.slice(-queries.length)).toEqual(queries.map((q) => q.toLowerCase()));
  expect(new Set(texts.slice(0, -queries.length))).toEqual(new Set([...feed].map(([title, summary]) => `${title}\n${summary}`)));
  for (const p of payloads.filter((x) => x.task === 'news-enrich'))
    for (const a of JSON.parse(p.input) as Record<string, unknown>[]) {
      expect(Object.keys(a)).toEqual(['id', 'title', 'summary']);
      expect(a.summary).toBe(feed.get(a.title as string));
    }
  for (const p of payloads.filter((x) => x.task === 'coin-translate')) expect(Object.keys(JSON.parse(p.input) as object)).toEqual(['text']);
});
