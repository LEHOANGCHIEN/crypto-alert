import { test, expect, type Page } from '@playwright/test';
import { resetApp } from '../../helpers/reset';
import { api, runJob, setSource, trackPageErrors, vi, waitLive, type Source } from '../../helpers/markets';

test.beforeEach(async ({ request }) => resetApp(request));

type SourceStatus = { provider: string; status: string; lastSuccessAt: string | null; lastErrorCode: string | null };
type Health = { status: string; sources: { catalog: SourceStatus & { callsToday: number; dailyBudget: number }; derivatives: SourceStatus; sentiment: SourceStatus } };

const unavailable = (page: Page, container: string) => page.getByTestId(container).getByTestId('source-unavailable');
const CATALOG_JOBS = ['catalog-global', 'catalog-markets-1', 'catalog-categories', 'catalog-trending'];

async function fail(request: Parameters<typeof setSource>[0], source: Source, clearCache: boolean, jobs: string[]) {
  await setSource(request, source, true, clearCache);
  for (const j of jobs) await runJob(request, j);
}

test('AC-SRC-01 source status and degraded states', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const errors = trackPageErrors(page);

  // /health lists the three sources (mock: ok); /status shows them with translated status and last update.
  const health = await api<Health>(request, '/health');
  for (const name of ['catalog', 'derivatives', 'sentiment'] as const) {
    expect(health.sources[name], name).toMatchObject({ provider: 'mock', status: 'ok', lastErrorCode: null });
    expect(health.sources[name].lastSuccessAt).not.toBeNull();
  }
  expect(health.sources.catalog).toMatchObject({ callsToday: 0, dailyBudget: 300 });
  expect(health.status).toBe('ok'); // sources never change the overall status
  await page.goto('/status');
  for (const [name, label] of [['catalog', 'Dữ liệu thị trường'], ['derivatives', 'Phái sinh'], ['sentiment', 'Tâm lý thị trường']] as const) {
    const row = page.getByTestId(`sys-source-${name}`);
    await expect(row).toContainText(label);
    await expect(page.getByTestId(`sys-source-${name}-status`)).toHaveText('Bình thường');
    await expect(page.getByTestId(`sys-source-${name}-updated`)).toHaveText(vi.dateTime(Date.parse(health.sources[name].lastSuccessAt!)));
  }

  // Catalog failing, jobs run: status stale; home and /markets/crypto still show the cached values + "Cập nhật HH:mm".
  await page.goto('/markets/crypto');
  await expect(page.getByTestId('global-cap')).not.toHaveText('—'); // wait until the catalog has loaded, then read the value
  const cap = await page.getByTestId('global-cap').innerText();
  await fail(request, 'catalog', false, CATALOG_JOBS);
  const stale = await api<Health>(request, '/health');
  expect(stale.sources.catalog).toMatchObject({ status: 'stale', lastErrorCode: 'HTTP_503' });
  expect(stale.sources.derivatives.status).toBe('ok');
  for (const path of ['/', '/markets/crypto']) {
    await page.goto(path);
    await expect(page.getByTestId('global-cap')).toHaveText(cap);
    await expect(page.getByTestId('updated-at-catalog').first()).toHaveText(`Cập nhật ${vi.hm(Date.parse(stale.sources.catalog.lastSuccessAt!))}`);
    await expect(page.getByTestId('source-unavailable')).toHaveCount(0);
  }
  await page.goto('/status');
  await expect(page.getByTestId('sys-source-catalog-status')).toHaveText('Đang hiển thị dữ liệu đã lưu');
  await expect(page.getByTestId('sys-source-catalog-error')).toHaveText('HTTP_503');

  // Catalog cache cleared as well: every catalog-dependent section shows "Tạm thời không khả dụng"…
  await fail(request, 'catalog', true, CATALOG_JOBS);
  expect((await api<Health>(request, '/health')).sources.catalog.status).toBe('unavailable');
  await page.goto('/');
  await waitLive(page, 'page-home');
  for (const c of ['global-card', 'dominance-card']) await expect(unavailable(page, c)).toHaveText('Tạm thời không khả dụng');
  await page.getByTestId('movers-tab-trending').click();
  await expect(page.getByTestId('home-movers').getByTestId('source-unavailable')).toBeVisible();
  // …while Binance-based sections still work.
  await expect(page.getByTestId('summary-price-BTCUSDT')).toBeVisible();
  await expect(page.getByTestId('movers-tab-gainers')).toBeVisible();
  await page.getByTestId('movers-tab-gainers').click();
  await expect(page.locator('[data-testid^="mover-row-"]')).toHaveCount(6);

  await page.goto('/markets/crypto');
  await waitLive(page, 'page-markets');
  for (const c of ['global-card', 'stablecoin-card', 'dominance-card', 'ranking']) await expect(unavailable(page, c)).toBeVisible();
  await expect(page.getByTestId('markets-chip-BTCUSDT')).toBeVisible();
  await expect(page.locator('[data-testid^="markets-gainers-row-"]')).toHaveCount(5);

  await page.goto('/heatmap');
  await expect(page.getByTestId('page-heatmap').getByTestId('source-unavailable')).toBeVisible();
  await page.goto('/screener');
  await expect(page.getByTestId('screener-count')).toHaveText('8 kết quả'); // rows come from Binance
  await expect(page.getByTestId('scr-price-BTCUSDT')).toBeVisible();
  await expect(page.getByTestId('scr-marketCap-BTCUSDT')).toHaveText('—');
  await expect(page.getByTestId('screener-table-row-BTCUSDT').getByTestId('screener-table-cell-category')).toHaveText('—');

  // Derivatives failing + cache cleared: the derivatives card, and the screener funding / OI columns.
  await setSource(request, 'catalog', false);
  await runJob(request, 'catalog-global');
  await fail(request, 'derivatives', true, ['derivatives-funding', 'derivatives-tickers']);
  expect((await api<Health>(request, '/health')).sources.derivatives.status).toBe('unavailable');
  await page.goto('/markets/crypto');
  await expect(unavailable(page, 'derivatives-card')).toBeVisible();
  await page.goto('/screener');
  await expect(page.getByTestId('scr-funding-BTCUSDT')).toHaveCount(0);
  await expect(page.getByTestId('screener-table-row-BTCUSDT').getByTestId('screener-table-cell-funding')).toHaveText('—');
  await page.getByTestId('screener-tab-derivatives').click();
  for (const col of ['funding', 'openInterest', 'liquidations']) {
    const cells = page.locator(`[data-testid="screener-table-cell-${col}"]`);
    await expect(cells).toHaveCount(8);
    for (const t of await cells.allInnerTexts()) expect(t.trim(), col).toBe('—');
  }
  await expect(page.getByTestId('scr-price-BTCUSDT')).toHaveCount(0); // that tab has no price column, rows still listed
  await expect(page.getByTestId('screener-count')).toHaveText('8 kết quả');

  // Sentiment failing + cache cleared: gauge (home) and the Fear & Greed chart (markets).
  await fail(request, 'sentiment', true, ['sentiment-fear-greed']);
  expect((await api<Health>(request, '/health')).sources.sentiment.status).toBe('unavailable');
  await page.goto('/');
  await expect(unavailable(page, 'fg-card')).toBeVisible();
  await page.goto('/markets/crypto');
  await expect(unavailable(page, 'fg-chart-card')).toBeVisible();
  await expect(page.getByTestId('global-cap')).toBeVisible(); // the catalog recovered and is untouched

  // Recovery: the next successful run clears the state.
  await setSource(request, 'derivatives', false);
  await runJob(request, 'derivatives-funding');
  await runJob(request, 'derivatives-tickers');
  await page.goto('/markets/crypto');
  await expect(page.getByTestId('deriv-oi')).toBeVisible();
  errors.expectNone();
});

test('AC-SRC-02 no request leaves the app origin', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const foreign: string[] = [];
  page.on('request', (r) => {
    const u = r.url();
    if (/^(data|blob|about):/.test(u)) return;
    if (new URL(u).origin !== origin) foreign.push(u);
  });
  page.on('websocket', (ws) => {
    if (new URL(ws.url()).host !== new URL(origin).host) foreign.push(ws.url());
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  const pages: [string, string][] = [['/', 'page-home'], ['/markets/crypto', 'page-markets'], ['/screener', 'page-screener'], ['/heatmap', 'page-heatmap']];
  for (const theme of ['dark', 'light']) {
    for (const locale of ['vi', 'en']) {
      await page.addInitScript(([t, l]) => {
        localStorage.setItem('crypto-alert.theme', t);
        localStorage.setItem('crypto-alert.locale', l);
      }, [theme, locale]);
      for (const [path, id] of pages) {
        await page.goto(path);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expect(page.locator('html')).toHaveAttribute('lang', locale);
        await waitLive(page, id);
        await page.waitForLoadState('networkidle');
      }
    }
  }
  expect(foreign, 'requests to other hosts').toEqual([]);
});
