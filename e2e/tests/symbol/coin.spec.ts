import { test, expect, type APIRequestContext, type Page, type Request } from '@playwright/test';
import { resetApp } from '../../helpers/reset';
import { DEMO } from '../../helpers/auth';
import { pinOpenCandle, pushTick, lastPrice, left, viPrice, type Candle, type Ticker } from '../../helpers/market';
import { pricePrecision, round, viDateTime } from '../../helpers/alerts';
import { vi } from '../../helpers/markets';

test.beforeEach(async ({ request }) => resetApp(request));

const signed = (v: number, d = 2) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${viPrice(Math.abs(v), d)}`;

const TZ = 'Asia/Ho_Chi_Minh'; // guest timezone
const RANGES = ['24h', '1W', '1M', '3M', '6M', 'YTD', '1Y', '5Y', '10Y', 'All'] as const;
type Range = (typeof RANGES)[number];
const LABEL_VI: Record<Range, string> = { '24h': '24h', '1W': '1T', '1M': '1th', '3M': '3th', '6M': '6th', YTD: 'YTD', '1Y': '1N', '5Y': '5N', '10Y': '10N', All: 'Tất cả' };

/** Whole days since 1 January in the guest timezone (independent of the app's helper). */
function ytdDays(now = Date.now()): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now).map((x) => [x.type, x.value]));
  return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day) - Date.UTC(+p.year, 0, 1)) / 86_400_000);
}

/** AC-COIN-02: interval × limit the chart requests per range. */
const CHART_QUERY: Record<Range, () => { interval: string; limit: number }> = {
  '24h': () => ({ interval: '5m', limit: 288 }),
  '1W': () => ({ interval: '1h', limit: 168 }),
  '1M': () => ({ interval: '4h', limit: 180 }),
  '3M': () => ({ interval: '1d', limit: 90 }),
  '6M': () => ({ interval: '1d', limit: 180 }),
  YTD: () => ({ interval: '1d', limit: Math.max(1, ytdDays()) }),
  '1Y': () => ({ interval: '1d', limit: 365 }),
  '5Y': () => ({ interval: '1w', limit: 260 }),
  '10Y': () => ({ interval: '1w', limit: 520 }),
  All: () => ({ interval: '1w', limit: 1000 }),
};

const isKlines = (r: Request, q: { interval: string; limit: number }) => {
  const u = new URL(r.url());
  return u.pathname === '/api/v1/market/klines' && u.searchParams.get('symbol') === 'BTCUSDT' && u.searchParams.get('interval') === q.interval && u.searchParams.get('limit') === String(q.limit);
};

async function apiKlines(request: APIRequestContext, symbol: string, q: { interval: string; limit: number }): Promise<Candle[]> {
  const res = await request.get(`/api/v1/market/klines?symbol=${symbol}&interval=${q.interval}&limit=${q.limit}`);
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { data: Candle[] }).data;
}

async function apiTicker(request: APIRequestContext, symbol: string): Promise<Ticker & { highPrice: number; lowPrice: number; openPrice: number; volume: number }> {
  const res = await request.get('/api/v1/market/tickers');
  return ((await res.json()) as { data: (Ticker & { highPrice: number; lowPrice: number; volume: number })[] }).data.find((t) => t.symbol === symbol) as never;
}

const changeOf = (c: Candle[]) => ((c[c.length - 1].close - c[0].close) / c[0].close) * 100;
const viPercent = (v: number) => {
  const abs = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(v));
  return `${Number(Math.abs(v).toFixed(2)) === 0 ? '' : v > 0 ? '+' : '−'}${abs}%`;
};
const iso = (ms: number) => new Date(ms).toISOString();

/** Opens a coin page and waits until the ticker subscription is acknowledged (`data-live`). */
async function openCoin(page: Page, symbol = 'BTCUSDT') {
  await page.goto(`/symbols/${symbol}`);
  await expect(page.getByTestId('coin-page')).toHaveAttribute('data-live', 'true');
}

test('AC-COIN-01 symbol page header, tabs and redirects', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await pinOpenCandle(request, 'BTCUSDT');
  const precision = await pricePrecision(request, 'BTCUSDT');
  const ticker = await apiTicker(request, 'BTCUSDT');
  await openCoin(page);

  await expect(page.getByTestId('coin-avatar')).toHaveText('B');
  await expect(page.getByTestId('coin-name')).toHaveText('Bitcoin');
  await expect(page.getByTestId('coin-pair')).toHaveText('BTCUSDT · Binance Spot · Đang giao dịch');
  await expect(page.getByTestId('coin-rank')).toHaveText('#1'); // CoinGecko rank badge
  await expect(page.getByTestId('coin-quote')).toHaveText('USDT');
  await expect(page.getByTestId('breadcrumb')).toContainText('Thị trường');
  await expect(page.getByTestId('breadcrumb')).toContainText('Tiền mã hóa');
  await expect(page.getByTestId('breadcrumb').locator('[aria-current="page"]')).toHaveText('Bitcoin');
  await expect(page.getByTestId('coin-star-BTCUSDT')).toBeVisible();
  await expect(page.getByTestId('coin-star-BTCUSDT')).toContainText('Theo dõi');
  await expect(page.getByTestId('coin-create-alert')).toHaveText('Tạo cảnh báo');
  await expect(page.getByTestId('coin-price')).toHaveText(viPrice(ticker.lastPrice, precision));
  await expect(page.getByTestId('coin-change')).toHaveText(viPercent(ticker.priceChangePercent));
  await expect(page.getByTestId('coin-change-abs')).toHaveText(signed(ticker.lastPrice - ticker.openPrice, precision));
  const cls = (await page.getByTestId('coin-change').getAttribute('class')) ?? '';
  const parent = (await page.getByTestId('coin-change').evaluate((e) => e.parentElement?.className ?? '')) + cls;
  expect(parent).toMatch(ticker.priceChangePercent > 0 ? /text-up/ : /text-down/);
  await expect(page.getByTestId('coin-updated')).toHaveText(/^Cập nhật lúc \d{2}:\d{2}:\d{2} \(GMT\+7\) · thay đổi 24 giờ$/);

  // A mock tick updates the price within 2 s.
  const price = round(ticker.lastPrice + 123, precision);
  const deadline = Date.now() + 2000;
  await pushTick(request, 'BTCUSDT', price);
  await expect(page.getByTestId('coin-price')).toHaveText(viPrice(price, precision), { timeout: left(deadline) });

  // Create alert: a guest goes to /login and comes back (return-to).
  await page.getByTestId('coin-create-alert').click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/symbols\/BTCUSDT$/);
  await expect(page.getByTestId('coin-page')).toHaveAttribute('data-live', 'true');

  // Star: guest gets the login prompt (nothing saved); logged-in user adds and removes (watchlist rules of F6).
  await page.getByTestId('coin-star-BTCUSDT').click();
  await expect(page.getByTestId('watchlist-login-prompt')).toBeVisible();
  await expect(page.getByTestId('coin-star-BTCUSDT')).toHaveAttribute('aria-pressed', 'false');
  // Create alert as a guest, log in on the login page: the user returns to the symbol page (return-to).
  await openCoin(page); // closes the watchlist login prompt (still a guest)
  await page.getByTestId('coin-create-alert').click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('page-login')).toBeVisible();
  await page.getByTestId('field-email').fill(DEMO.email);
  await page.getByTestId('field-password').fill(DEMO.password);
  await page.getByTestId('submit-login').click();
  await expect(page.getByTestId('user-menu')).toBeVisible();
  await expect(page).toHaveURL(/\/symbols\/BTCUSDT$/);
  await expect(page.getByTestId('coin-page')).toHaveAttribute('data-live', 'true');
  await openCoin(page);
  // The demo user already watches BTCUSDT (seed): the star is filled; click removes, click again adds.
  await expect(page.getByTestId('coin-star-BTCUSDT')).toHaveAttribute('aria-pressed', 'true');
  const removed = page.waitForResponse((r) => r.url().includes('/api/v1/watchlist/BTCUSDT') && r.request().method() === 'DELETE' && r.status() !== 401);
  await page.getByTestId('coin-star-BTCUSDT').click();
  expect((await removed).ok()).toBe(true);
  await expect(page.getByTestId('coin-star-BTCUSDT')).toHaveAttribute('aria-pressed', 'false');
  const added = page.waitForResponse((r) => r.url().includes('/api/v1/watchlist/BTCUSDT') && r.request().method() === 'PUT' && r.status() !== 401);
  await page.getByTestId('coin-star-BTCUSDT').click();
  expect((await added).ok()).toBe(true);
  await expect(page.getByTestId('coin-star-BTCUSDT')).toHaveAttribute('aria-pressed', 'true');

  // Create alert (logged in): the existing new-alert dialog opens with the symbol preselected.
  await page.getByTestId('coin-create-alert').click();
  await expect(page.getByTestId('alerts-dialog')).toBeVisible();
  await expect(page.locator('#dialogSymbol')).toHaveValue('BTCUSDT');
  await page.getByTestId('dialog-cancel').click();
  await expect(page.getByTestId('alerts-dialog')).toHaveCount(0);

  // Tabs are links to the sub-routes; the active one has aria-current="page".
  const tabs = { overview: '/symbols/BTCUSDT', technicals: '/symbols/BTCUSDT/technicals', seasonals: '/symbols/BTCUSDT/seasonals', pairs: '/symbols/BTCUSDT/pairs', derivatives: '/symbols/BTCUSDT/derivatives', news: '/symbols/BTCUSDT/news', community: '/symbols/BTCUSDT/community' };
  for (const [tab, href] of Object.entries(tabs)) await expect(page.getByTestId(`symbol-tab-${tab}`)).toHaveAttribute('href', href);
  await expect(page.getByTestId('symbol-tab-overview')).toHaveAttribute('aria-current', 'page');
  for (const tab of ['technicals', 'seasonals', 'pairs', 'derivatives', 'news', 'community']) {
    await page.getByTestId(`symbol-tab-${tab}`).click();
    await expect(page).toHaveURL(new RegExp(`/symbols/BTCUSDT/${tab}$`));
    await expect(page.getByTestId(`symbol-tab-${tab}`)).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('symbol-tab-overview')).not.toHaveAttribute('aria-current', 'page');
  }
  await page.getByTestId('symbol-tab-overview').click();
  await expect(page).toHaveURL(/\/symbols\/BTCUSDT$/);

  // "Open Supercharts" → the chart page; the pair name in the chart header links back here.
  await expect(page.getByTestId('coin-open-chart')).toContainText('Mở siêu biểu đồ');
  await page.getByTestId('coin-open-chart').click();
  await expect(page).toHaveURL(/\/chart\/BTCUSDT$/);
  await expect(page.getByTestId('chart-root')).toHaveAttribute('data-live', 'BTCUSDT:1h');
  await page.getByTestId('chart-symbol-link').click();
  await expect(page).toHaveURL(/\/symbols\/BTCUSDT$/);

  // Old and lower-case URLs: /coin keeps the query string, lower case is normalized (also with a tab), an unknown tab shows the overview.
  await page.goto('/coin/ETHUSDT?x=1');
  await expect(page).toHaveURL(/\/symbols\/ETHUSDT\?x=1$/);
  await page.goto('/coin/ethusdt');
  await expect(page).toHaveURL(/\/symbols\/ETHUSDT$/);
  await page.goto('/symbols/ethusdt');
  await expect(page).toHaveURL(/\/symbols\/ETHUSDT$/);
  await expect(page.getByTestId('coin-name')).toHaveText('Ethereum');
  await page.goto('/symbols/ethusdt/pairs');
  await expect(page).toHaveURL(/\/symbols\/ETHUSDT\/pairs$/);
  await page.goto('/symbols/BTCUSDT/nonsense');
  await expect(page).toHaveURL(/\/symbols\/BTCUSDT$/);
  await expect(page.getByTestId('symbol-tab-overview')).toHaveAttribute('aria-current', 'page');

  // Without CoinGecko data the rank badge is hidden (and the name falls back to the built-in one).
  await request.post('/api/v1/test/sources/state', { data: { source: 'catalog', failing: false, clearCache: true } });
  await page.goto('/symbols/BTCUSDT');
  await expect(page.getByTestId('coin-name')).toHaveText('Bitcoin');
  await expect(page.getByTestId('coin-rank')).toHaveCount(0);

  // An unknown pair shows a translated message with a link to BTCUSDT.
  await page.goto('/symbols/FAKEUSDT');
  await expect(page.getByTestId('coin-not-found')).toContainText('Không tìm thấy cặp');
  await page.getByTestId('coin-not-found-link').click();
  await expect(page).toHaveURL(/\/symbols\/BTCUSDT$/);
  await expect(page.getByTestId('coin-name')).toHaveText('Bitcoin');
});

test('AC-COIN-02 range chart', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await pinOpenCandle(request, 'BTCUSDT');
  const precision = await pricePrecision(request, 'BTCUSDT');
  const chart = page.getByTestId('coin-chart');

  // Default range 1M = 4h × 180 (7c: was 1D = 5m × 288); ten range buttons.
  const first = page.waitForRequest((r) => isKlines(r, CHART_QUERY['1M']()));
  await openCoin(page);
  await first;
  for (const r of RANGES) await expect(page.getByTestId(`coin-range-${r}`)).toBeVisible();
  await expect(page.locator('[data-testid^="coin-range-"]:not([data-testid^="coin-range-pct-"])')).toHaveCount(10);
  await expect(page.getByTestId('coin-range-1M')).toHaveAttribute('aria-pressed', 'true');
  await expect(chart).toHaveAttribute('data-range', '1M');
  await expect(chart).toHaveAttribute('data-candle-count', '180');
  await expect(page.locator('#tv-attr-logo')).toBeVisible(); // attribution logo stays on

  // Every range requests exactly its interval × limit; the area is colored by the range's change; the dashed line sits at the first close.
  for (const range of [...RANGES.filter((r) => r !== '1M'), '1M' as const]) {
    const q = CHART_QUERY[range]();
    const requested = page.waitForRequest((r) => isKlines(r, q));
    await page.getByTestId(`coin-range-${range}`).click();
    await requested;
    await expect(page.getByTestId(`coin-range-${range}`)).toHaveAttribute('aria-pressed', 'true');
    await expect(chart).toHaveAttribute('data-range', range);
    await expect(chart).toHaveAttribute('data-candle-count', String(q.limit));
    const candles = await apiKlines(request, 'BTCUSDT', q);
    expect(candles).toHaveLength(q.limit);
    const change = changeOf(candles);
    await expect(chart).toHaveAttribute('data-direction', change > 0 ? 'up' : change < 0 ? 'down' : 'flat');
    await expect(chart).toHaveAttribute('data-first-close', String(candles[0].close));
    await expect(chart).toHaveAttribute('data-last-close', String(candles[candles.length - 1].close));
    // The line color is the up/down token of the range's direction.
    await expect(chart).toHaveAttribute('data-series-color', (await chart.getAttribute(change > 0 ? 'data-chart-up' : 'data-chart-down')) as string);
  }

  // Crosshair tooltip shows time + price of the hovered point.
  const candles = await apiKlines(request, 'BTCUSDT', CHART_QUERY['1M']());
  const box = (await chart.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
  const tip = page.getByTestId('coin-tooltip');
  await expect(tip).toBeVisible();
  const time = Number(await tip.getAttribute('data-time'));
  const price = Number(await tip.getAttribute('data-price'));
  const hovered = candles.find((c) => c.openTime === time);
  expect(hovered).toBeDefined();
  expect(price).toBe((hovered as Candle).close);
  await expect(tip).toContainText(viDateTime(iso(time)));
  await expect(tip).toContainText(viPrice(price, precision));
  await page.mouse.move(box.x + box.width / 2, box.y - 40); // leaving the chart hides it
  await expect(tip).toHaveCount(0);
});

test('AC-COIN-03 performance in the range buttons', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await pinOpenCandle(request, 'BTCUSDT');
  await openCoin(page);

  // Expected values computed independently from the same klines (e2e checks 24h, 1M and All exactly; the rest too).
  const daily = await apiKlines(request, 'BTCUSDT', { interval: '1d', limit: 365 });
  const weekly = await apiKlines(request, 'BTCUSDT', { interval: '1w', limit: 1000 });
  const expected: Record<Range, number> = {
    '24h': changeOf(await apiKlines(request, 'BTCUSDT', { interval: '5m', limit: 288 })),
    '1W': changeOf(await apiKlines(request, 'BTCUSDT', { interval: '1h', limit: 168 })),
    '1M': changeOf(await apiKlines(request, 'BTCUSDT', { interval: '4h', limit: 180 })),
    '3M': changeOf(daily.slice(-90)),
    '6M': changeOf(daily.slice(-180)),
    YTD: changeOf(daily.slice(-Math.max(1, ytdDays()))),
    '1Y': changeOf(daily),
    '5Y': changeOf(weekly.slice(-260)),
    '10Y': changeOf(weekly.slice(-520)),
    All: changeOf(weekly),
  };
  for (const range of RANGES) {
    const pct = page.getByTestId(`coin-range-pct-${range}`);
    await expect(pct).toHaveText(viPercent(expected[range]));
    const sign = Number(Math.abs(expected[range]).toFixed(2)) === 0 ? 'flat' : expected[range] > 0 ? 'up' : 'down';
    if (sign !== 'flat') await expect(pct).toHaveClass(sign === 'up' ? /text-up/ : /text-down/);
    await expect(page.getByTestId(`coin-range-${range}`)).toContainText(LABEL_VI[range]);
  }
  await expect(page.getByTestId('coin-range-1M')).toHaveAttribute('aria-pressed', 'true'); // default range
  await expect(page.locator('[data-testid^="coin-tile-"]')).toHaveCount(0); // no separate tile row any more

  // Clicking a button selects that range in the chart (and requests its interval × limit).
  const q = CHART_QUERY['All']();
  const requested = page.waitForRequest((r) => isKlines(r, q));
  await page.getByTestId('coin-range-All').click();
  await requested;
  await expect(page.getByTestId('coin-range-All')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('coin-range-1M')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('coin-chart')).toHaveAttribute('data-range', 'All');
  await expect(page.getByTestId('coin-chart')).toHaveAttribute('data-candle-count', String(q.limit));
});

test('AC-COIN-04 key stats and project info', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await pinOpenCandle(request, 'BTCUSDT');
  await pushTick(request, 'BTCUSDT', (await lastPrice(request, 'BTCUSDT')) + 10); // widens the 24h range a little
  const precision = await pricePrecision(request, 'BTCUSDT');
  const ticker = await apiTicker(request, 'BTCUSDT');
  const o = ((await (await request.get('/api/v1/symbols/BTCUSDT/overview')).json()) as { data: Record<string, number | null> }).data as Record<string, number>;
  const profile = ((await (await request.get('/api/v1/symbols/BTCUSDT/profile')).json()) as { data: Record<string, string> }).data;
  await openCoin(page); // guest: the page works without login

  // Key stats: CoinGecko, 52-week, 24h range, Binance Futures; the values equal the API.
  const stat = (key: string) => page.getByTestId(`coin-stat-${key}`);
  await expect(page.getByTestId('coin-stats')).toContainText('Số liệu chính');
  await expect(stat('marketCap')).toHaveText(vi.usd(o.marketCapUsd));
  await expect(stat('fdv')).toHaveText(vi.usd(o.fdvUsd));
  await expect(stat('volQuote')).toHaveText(vi.usd(ticker.quoteVolume));
  await expect(stat('supply')).toHaveText(`${vi.compact(o.circulatingSupply)} / ${vi.compact(o.maxSupply)}`);
  await expect(stat('ath')).toContainText(vi.autoPrice(o.athUsd));
  await expect(stat('ath')).toContainText(vi.percent(o.athChangePct));
  // 52-week high/low: computed here from the daily candles (max high / min low of the last 365), then compared with the API and the page.
  const daily = ((await (await request.get('/api/v1/market/klines?symbol=BTCUSDT&interval=1d&limit=365')).json()) as { data: { high: number; low: number }[] }).data;
  expect(daily.length).toBeGreaterThan(0);
  const high52 = Math.max(...daily.map((c) => c.high));
  const low52 = Math.min(...daily.map((c) => c.low));
  expect(o.high52w).toBe(high52);
  expect(o.low52w).toBe(low52);
  await expect(stat('high52')).toHaveText(viPrice(high52, precision));
  await expect(stat('low52')).toHaveText(viPrice(low52, precision));
  await expect(stat('high24')).toHaveText(viPrice(ticker.highPrice, precision));
  await expect(stat('low24')).toHaveText(viPrice(ticker.lowPrice, precision));
  await expect(stat('openInterest')).toHaveText(vi.usd(o.openInterestUsd));
  await expect(stat('funding')).toHaveText(vi.funding(o.fundingRate));

  // Project info: category, external links (new tab, noopener noreferrer), hashing algorithm, plain-text description with "Read more".
  const project = page.getByTestId('coin-project');
  await expect(project).toContainText('Thông tin dự án');
  for (const [id, url] of [['website', profile.homepageUrl], ['source', profile.sourceCodeUrl], ['explorer', profile.explorerUrl], ['whitepaper', profile.whitepaperUrl]]) {
    const link = page.getByTestId(`coin-link-${id}`);
    await expect(link).toHaveAttribute('href', url);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  }
  await expect(page.getByTestId('coin-project-hashing')).toHaveText('SHA-256');
  // Phase 7c2 (O1): Vietnamese UI shows the Vietnamese description (BTC has one), no "original" label.
  const desc = page.getByTestId('coin-description');
  await expect(desc).toContainText('Bitcoin là đồng tiền điện tử thành công đầu tiên');
  await expect(desc).not.toContainText('Bitcoin is the first successful internet money');
  await expect(page.getByTestId('profile-description-lang')).toHaveCount(0);
  expect(await desc.locator('a, script').count()).toBe(0); // plain text, no HTML
  const shortText = (await desc.innerText()).replace(/Xem thêm$/, '').trim();
  expect(shortText.length).toBeLessThanOrEqual(601);
  expect(shortText.endsWith('…')).toBe(true);
  await expect(page.getByTestId('coin-description-toggle')).toHaveAttribute('aria-expanded', 'false');
  await page.getByTestId('coin-description-toggle').click();
  await expect(page.getByTestId('coin-description-toggle')).toHaveAttribute('aria-expanded', 'true');
  await expect(desc).toContainText('Phí & phần thưởng <halve> giảm một nửa'); // the stored text, entities decoded, shown as text
  await expect(page.getByTestId('coin-attribution')).toHaveText('Dữ liệu: CoinGecko');

  // ETH has no Vietnamese text: the English text with the translated "original" label (Vietnamese UI) ...
  await openCoin(page, 'ETHUSDT');
  await expect(page.getByTestId('coin-description')).toContainText('Ethereum is a global, open-source platform');
  await expect(page.getByTestId('profile-description-lang')).toHaveText('Mô tả gốc bằng tiếng Anh');
  // ... and the English UI always shows the English description, without the label, for both coins.
  await page.evaluate(() => localStorage.setItem('crypto-alert.locale', 'en'));
  for (const [symbol, text] of [['ETHUSDT', 'Ethereum is a global, open-source platform'], ['BTCUSDT', 'Bitcoin is the first successful internet money']]) {
    await openCoin(page, symbol);
    await expect(page.getByTestId('coin-description')).toContainText(text);
    await expect(page.getByTestId('coin-description')).not.toContainText('Bitcoin là');
    await expect(page.getByTestId('profile-description-lang')).toHaveCount(0);
  }
  await page.evaluate(() => localStorage.setItem('crypto-alert.locale', 'vi'));

  // A coin CoinGecko has no project info for: the translated message; missing values "—".
  await page.goto('/symbols/LINKUSDT');
  await expect(page.getByTestId('coin-project-empty')).toHaveText('Không có thông tin dự án cho cặp này');
  await expect(page.getByTestId('coin-attribution')).toBeVisible();
  await page.goto('/symbols/BTCUSDT');
  await request.post('/api/v1/test/sources/state', { data: { source: 'catalog', failing: false, clearCache: true } });
  await page.reload();
  await expect(stat('marketCap')).toHaveText('—');
  await expect(stat('fdv')).toHaveText('—');
  await expect(stat('supply')).toHaveText('—');
  await expect(stat('ath')).toHaveText('—');
  await expect(page.getByTestId('coin-project-empty')).toBeVisible();

  // Desktop: key stats and project info side by side under the chart.
  const chartBox = (await page.getByTestId('coin-chart').boundingBox())!;
  const statsBox = (await page.getByTestId('coin-stats').boundingBox())!;
  const projectBox = (await page.getByTestId('coin-project').boundingBox())!;
  expect(statsBox.y).toBeGreaterThanOrEqual(chartBox.y + chartBox.height);
  expect(projectBox.x).toBeGreaterThanOrEqual(statsBox.x + statsBox.width - 1);
  expect(Math.abs(projectBox.y - statsBox.y)).toBeLessThanOrEqual(2);

  // Mobile 390×844: single column (project info below the stats below the chart), no horizontal scroll.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('coin-chart')).toHaveAttribute('data-candle-count', '180');
  const m = {
    chart: (await page.getByTestId('coin-chart').boundingBox())!,
    stats: (await page.getByTestId('coin-stats').boundingBox())!,
    project: (await page.getByTestId('coin-project').boundingBox())!,
  };
  expect(m.stats.y).toBeGreaterThanOrEqual(m.chart.y + m.chart.height);
  expect(m.project.y).toBeGreaterThanOrEqual(m.stats.y + m.stats.height);
  expect(m.stats.x).toBeLessThan(m.chart.x + m.chart.width / 2);
  expect(m.stats.x + m.stats.width).toBeLessThanOrEqual(390);
  expect(m.project.x + m.project.width).toBeLessThanOrEqual(390);
  const overflow = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    main: (document.querySelector('main') as HTMLElement).scrollWidth - (document.querySelector('main') as HTMLElement).clientWidth,
  }));
  expect(overflow.page).toBeLessThanOrEqual(0);
  expect(overflow.main).toBeLessThanOrEqual(0);
});
