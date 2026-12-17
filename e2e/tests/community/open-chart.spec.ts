import { expect, test } from '@playwright/test';
import { openChart } from '../../helpers/chart';
import { ApiUser, publishIdea } from '../../helpers/community';
import type { Candle } from '../../helpers/market';
import { api } from '../../helpers/markets';
import { resetApp } from '../../helpers/reset';

test.beforeEach(async ({ request }) => resetApp(request));

test('AC-COMM-03 open the chart of an idea without touching own settings', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // An idea with 4h, a line chart, RSI on, MA 7 off and a range in the past.
  const candles = await api<Candle[]>(request, '/market/klines?symbol=BTCUSDT&interval=4h&limit=1000');
  const range = { from: candles[600].openTime / 1000, to: candles[700].openTime / 1000 };
  const author = await ApiUser.create('Chart Author');
  const ma = [{ period: 7, enabled: false }, { period: 25, enabled: true }, { period: 99, enabled: true }]; // prettier-ignore
  const { id, title } = await publishIdea(author, { title: 'Vùng giá này đã từng là hỗ trợ', state: { chartType: 'line', range, indicators: { ma, rsi: true, macd: false, volume: true } } });

  // The visitor has their own settings: bars, MACD on, volume off.
  await openChart(page);
  const root = page.getByTestId('chart-root');
  await page.getByTestId('chart-type-menu').click();
  await page.getByTestId('chart-type-bars').click();
  await page.getByTestId('indicators-button').click();
  await page.getByTestId('ind-macd-toggle').check();
  await page.getByTestId('ind-volume-toggle').uncheck();
  await page.keyboard.press('Escape');
  await expect(root).toHaveAttribute('data-panes', '2');
  const storage = () => page.evaluate(() => JSON.stringify(Object.entries({ ...localStorage }).sort()));
  const before = await storage();

  const expectIdeaChart = async () => {
    await expect(page.getByTestId('idea-bar-title')).toHaveText(`“${title}”`);
    await expect(page.getByTestId('tf-4h')).toHaveAttribute('aria-pressed', 'true');
    await expect(root).toHaveAttribute('data-chart-type', 'line');
    await expect(root).toHaveAttribute('data-ma-series', '25,99');
    await expect(root).toHaveAttribute('data-rsi-guides', '70,30');
    await expect(root).toHaveAttribute('data-macd-series', '');
    await expect(root).toHaveAttribute('data-visible-range', `${range.from},${range.to}`);
  };
  const expectOwnChart = async () => {
    await expect(page.getByTestId('idea-bar')).toHaveCount(0);
    await expect(page.getByTestId('tf-1h')).toHaveAttribute('aria-pressed', 'true');
    await expect(root).toHaveAttribute('data-chart-type', 'bars');
    await expect(root).toHaveAttribute('data-ma-series', '7,25,99');
    await expect(root).toHaveAttribute('data-rsi-guides', '');
    await expect(root).toHaveAttribute('data-macd-series', 'macd,signal,hist');
    await expect(root).toHaveAttribute('data-volume-count', '0');
  };

  // Idea page → "Open this chart".
  await page.goto(`/ideas/${id}`);
  await expect(page.getByTestId('page-idea')).toBeVisible();
  await page.getByTestId('idea-open-chart').click();
  await expect(page).toHaveURL(new RegExp(`/chart/BTCUSDT\\?idea=${id}$`));
  await expectIdeaChart();
  await page.reload();
  await expectIdeaChart();
  expect(await storage()).toBe(before);

  // Back to my settings.
  await page.getByTestId('idea-bar-restore').click();
  await expect(page).toHaveURL(/\/chart\/BTCUSDT$/);
  await expectOwnChart();
  expect(await storage()).toBe(before);

  // Another pair leaves the idea too, also when a setting was changed in between: only that change is saved.
  await page.goto(`/chart/BTCUSDT?idea=${id}`);
  await expect(page.getByTestId('chart-header')).toBeVisible();
  await expectIdeaChart();
  await page.getByTestId('indicators-button').click();
  await page.getByTestId('ind-volume-toggle').uncheck();
  await page.getByTestId('ind-volume-toggle').check();
  await page.keyboard.press('Escape');
  await page.getByTestId('market-row-ETHUSDT').click();
  await expect(page).toHaveURL(/\/chart\/ETHUSDT\?tf=1h$/);
  await expect(page.getByTestId('idea-bar')).toHaveCount(0);
  await expect(root).toHaveAttribute('data-chart-type', 'bars');
  await expect(root).toHaveAttribute('data-macd-series', 'macd,signal,hist');
  await expect(root).not.toHaveAttribute('data-volume-count', '0');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('crypto-alert.indicators')!) as { ma: unknown; rsi: boolean; macd: boolean; volume: boolean });
  expect(saved).toEqual({ ma: [7, 25, 99].map((period) => ({ period, enabled: true })), rsi: false, macd: true, volume: true });

  // An idea that does not exist, or belongs to another pair, leaves the normal chart.
  for (const url of ['/chart/BTCUSDT?idea=999999', `/chart/ETHUSDT?idea=${id}`, '/chart/BTCUSDT?idea=abc']) {
    await page.goto(url);
    await expect(page).toHaveURL(new RegExp(`${url.split('?')[0]}$`));
    await expect(root).toHaveAttribute('data-chart-type', 'bars');
  }
  await author.close();
});
