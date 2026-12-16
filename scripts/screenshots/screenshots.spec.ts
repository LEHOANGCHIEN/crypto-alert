import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { seedCommunity } from '../../backend/src/seed/seed-community';
import { loginViaUi } from '../../e2e/helpers/auth';
import { withDb } from '../../e2e/helpers/community';
import { setLanguage } from '../../e2e/helpers/lang';
import { prepareNews } from '../../e2e/helpers/news';
import { resetApp } from '../../e2e/helpers/reset';
import { chooseTheme } from '../../e2e/helpers/theme';

const DIR = join(__dirname, '../../docs/screenshots');
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

/** Opens a page and waits until `ready` is on screen and nothing is loading. */
async function open(page: Page, path: string, ready: string): Promise<void> {
  await page.goto(path, { waitUntil: 'networkidle' });
  await expect(page.getByTestId(ready).first()).toBeVisible();
}

async function shot(page: Page, name: string): Promise<void> {
  await expect(page.getByTestId('toast')).toHaveCount(0, { timeout: 10_000 }); // toasts close by themselves
  await page.screenshot({ path: join(DIR, `${name}.png`) });
}

async function askAssistant(page: Page, text: string): Promise<void> {
  const answers = page.getByTestId('assistant-message');
  const before = await answers.count();
  await page.getByTestId('assistant-input').fill(text);
  await page.getByTestId('assistant-send').click();
  await expect(answers).toHaveCount(before + 1);
  await expect(page.getByTestId('assistant-waiting')).toHaveCount(0);
}

test('screenshots', async ({ page, request }) => {
  // Every page photographed here also has to live within the Content-Security-Policy.
  const blocked: string[] = [];
  page.on('console', (m) => {
    if (/Content Security Policy|Refused to (load|execute|connect|apply|frame)/i.test(m.text())) blocked.push(`${page.url()}: ${m.text()}`);
  });

  await resetApp(request);
  await withDb((db) => seedCommunity(db)); // sample people, ideas with chart images, minds (test database only)
  await prepareNews(request);
  // The mock model marks its summaries with "[en] " for the tests; without the mark the English news read normally.
  await withDb((db) => db.$executeRaw`UPDATE news_articles SET summary_en = regexp_replace(summary_en, '^\\[en\\] ', ''), key_points_en = ARRAY(SELECT regexp_replace(k, '^\\[en\\] ', '') FROM unnest(key_points_en) AS k)`);
  const list = async (path: string) => ((await (await request.get(`/api/v1${path}`)).json()) as { data: { items: { id: number }[] } }).data.items;
  const [news] = await list('/news');
  const [idea] = await list('/ideas');

  await loginViaUi(page);
  await open(page, '/', 'page-home');
  await shot(page, 'home-dark');
  await chooseTheme(page, 'light');
  await open(page, '/', 'page-home');
  await shot(page, 'home-light');
  await chooseTheme(page, 'dark');

  await open(page, '/chart/BTCUSDT', 'chart-root');
  await page.getByTestId('indicators-button').click();
  await page.getByTestId('ind-rsi-toggle').check();
  await page.getByTestId('ind-macd-toggle').check();
  await page.getByTestId('indicators-close').click();
  await expect(page.getByTestId('legend-macd')).toBeVisible();
  await expect(page.getByTestId('legend-rsi')).toBeVisible();
  await shot(page, 'chart-indicators');

  await open(page, '/symbols/BTCUSDT', 'coin-page');
  await shot(page, 'symbol-overview');
  await open(page, '/markets/crypto', 'page-markets');
  await shot(page, 'markets');
  await open(page, '/screener', 'screener-table');
  await shot(page, 'screener');
  await open(page, '/heatmap', 'heat-tile-BTC');
  await shot(page, 'heatmap');
  await open(page, '/ideas', 'page-ideas');
  await shot(page, 'ideas');
  await open(page, `/ideas/${idea.id}`, 'page-idea');
  await shot(page, 'idea');
  await open(page, '/alerts', 'alerts-table');
  await shot(page, 'alerts');
  await open(page, '/notifications', 'notifications-page-list');
  await shot(page, 'notifications');
  await open(page, '/settings', 'page-settings');
  await shot(page, 'settings');

  await open(page, '/symbols/BTCUSDT', 'coin-page');
  await page.getByTestId('assistant-button').click();
  await askAssistant(page, 'Giá BTC hiện tại thế nào?');
  await askAssistant(page, 'Lọc coin vốn hoá trên 10 tỷ');
  await expect(page.getByTestId('assistant-screen-card')).toBeVisible();
  await shot(page, 'assistant');
  await page.getByTestId('assistant-close').click(); // the panel would stay open on the next pages

  // News and home in English: the mock translations of the news are only placeholders in Vietnamese.
  await open(page, '/', 'page-home');
  await setLanguage(page, 'en');
  await shot(page, 'home-en');
  await open(page, '/news', 'page-news');
  await shot(page, 'news');
  await open(page, `/news/${news.id}`, 'page-news-article');
  await shot(page, 'news-article');
  await open(page, '/', 'page-home');
  await setLanguage(page, 'vi');

  // The phone pictures show the default chart (the two extra panes are stored per browser).
  await open(page, '/chart/BTCUSDT', 'chart-root');
  await page.getByTestId('indicators-button').click();
  await page.getByTestId('ind-rsi-toggle').uncheck();
  await page.getByTestId('ind-macd-toggle').uncheck();
  await page.getByTestId('indicators-close').click();

  await page.setViewportSize(PHONE);
  await open(page, '/', 'page-home');
  await shot(page, 'mobile-home');
  await open(page, '/chart/BTCUSDT', 'chart-root');
  await shot(page, 'mobile-chart');
  await open(page, '/', 'page-home');
  await page.getByTestId('assistant-button').click();
  await expect(page.getByTestId('assistant-dock')).toBeVisible();
  await page.getByTestId('assistant-new').click();
  await askAssistant(page, 'Giá BTC hiện tại thế nào?');
  await shot(page, 'mobile-assistant');
  await page.setViewportSize(DESKTOP);

  expect(blocked, 'blocked by the Content-Security-Policy').toEqual([]);
});
