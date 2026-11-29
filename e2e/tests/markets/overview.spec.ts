import { test, expect } from '@playwright/test';
import { resetApp } from '../../helpers/reset';
import { loginViaUi } from '../../helpers/auth';
import { expectNoSiteOverflow } from '../../helpers/overflow';
import { left, pushTick } from '../../helpers/market';
import { api, pushLiquidation, vi, waitLive, type CatalogCoin, type Ticker } from '../../helpers/markets';

test.beforeEach(async ({ request }) => resetApp(request));

type Global = { totalMarketCapUsd: number; marketCapChange24hPct: number; totalVolumeUsd: number; volumeChange24hPct: number | null; btcDominance: number; ethDominance: number; stablecoinMarketCapUsd: number | null; stablecoinChange24hPct: number | null };
type Point = { t: number; totalMarketCapUsd: number; totalVolumeUsd: number; btcDominance: number; ethDominance: number };
type Derivatives = { openInterestUsd: number; avgFundingRate: number; longShortRatio: { BTCUSDT: number } };

const NAMES: Record<string, string> = { BTCUSDT: 'Bitcoin', ETHUSDT: 'Ethereum', BNBUSDT: 'BNB', XRPUSDT: 'XRP' };

test('AC-OVW-01 markets overview header and summary chips', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/markets/crypto');
  const root = page.getByTestId('page-markets');
  await waitLive(page, 'page-markets');

  // Breadcrumb Markets / Crypto, subtitle and h1 "Overview" with a dropdown listing three pages.
  await expect(page.getByTestId('breadcrumb')).toContainText('Thị trường');
  await expect(page.getByTestId('breadcrumb')).toContainText('Crypto');
  await expect(page.getByTestId('markets-subtitle')).toHaveText('Thị trường crypto');
  await expect(root.getByRole('heading', { level: 1 })).toContainText('Tổng quan');
  await page.getByTestId('markets-title-menu').click();
  const menu = page.getByTestId('markets-title-menu-menu');
  await expect(menu.getByRole('menuitem')).toHaveCount(3);
  await expect(page.getByTestId('markets-title-menu-item-crypto')).toHaveAttribute('href', '/markets/crypto');
  await expect(page.getByTestId('markets-title-menu-item-screener')).toHaveAttribute('href', '/screener');
  await expect(page.getByTestId('markets-title-menu-item-heatmap')).toHaveAttribute('href', '/heatmap');
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);

  // Chips for BTC, ETH, BNB, XRP: avatar, name, live price and 24h change with AC-MKT-04 colors.
  const tickers = await api<Ticker[]>(request, '/market/tickers');
  const symbols = await api<{ symbol: string; pricePrecision: number }[]>(request, '/market/symbols');
  for (const [symbol, name] of Object.entries(NAMES)) {
    const t = tickers.find((x) => x.symbol === symbol)!;
    const precision = symbols.find((s) => s.symbol === symbol)!.pricePrecision;
    const chip = page.getByTestId(`markets-chip-${symbol}`);
    await expect(chip).toContainText(name);
    await expect(chip).toContainText(name.charAt(0)); // letter avatar
    await expect(page.getByTestId(`markets-chip-price-${symbol}`)).toHaveText(vi.price(t.lastPrice, precision));
    const change = page.getByTestId(`markets-chip-change-${symbol}`);
    await expect(change).toHaveText(vi.percent(t.priceChangePercent));
    const dir = t.priceChangePercent > 0.005 ? 'up' : t.priceChangePercent < -0.005 ? 'down' : 'flat';
    await expect(change).toHaveAttribute('data-direction', dir);
  }

  // A mock tick on ETHUSDT updates its chip within 2 s.
  const deadline = Date.now() + 2000;
  await pushTick(request, 'ETHUSDT', 3777.77);
  await expect(page.getByTestId('markets-chip-price-ETHUSDT')).toHaveText(vi.price(3777.77), { timeout: left(deadline) });

  // Click → coin page; footer present on the markets page.
  await expect(page.getByTestId('site-footer')).toBeAttached();
  await page.getByTestId('markets-chip-ETHUSDT').click();
  await expect(page).toHaveURL(/\/symbols\/ETHUSDT$/);

  // Logged-in users see the same page.
  await loginViaUi(page);
  await page.goto('/markets/crypto');
  await expect(page.getByTestId('markets-chip-BTCUSDT')).toBeVisible();

  // 390×844: one column (chips stacked), no horizontal scroll.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('markets-chip-BTCUSDT')).toBeVisible();
  const a = (await page.getByTestId('markets-chip-BTCUSDT').boundingBox())!;
  const b = (await page.getByTestId('markets-chip-XRPUSDT').boundingBox())!;
  expect(Math.abs(a.x - b.x)).toBeLessThanOrEqual(1);
  expect(b.y).toBeGreaterThan(a.y);
  await expectNoSiteOverflow(page, 'markets 390');
});

test('AC-OVW-02 global market cap card and history chart', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const g = await api<Global>(request, '/catalog/global');
  await page.goto('/markets/crypto');
  const card = page.getByTestId('global-card');
  await expect(page.getByTestId('global-cap')).toHaveText(vi.usd(g.totalMarketCapUsd));
  await expect(page.getByTestId('global-cap-change')).toHaveText(vi.percent(g.marketCapChange24hPct));
  await expect(page.getByTestId('global-volume')).toHaveText(vi.usd(g.totalVolumeUsd));
  expect(g.volumeChange24hPct).not.toBeNull();
  await expect(page.getByTestId('global-volume-change')).toHaveText(vi.percent(g.volumeChange24hPct!));

  // Range pills 1D / 1W / 1M / All, default 1M; one request per selected range.
  for (const r of ['1D', '1W', '1M', 'ALL']) await expect(page.getByTestId(`global-range-${r}`)).toBeVisible();
  await expect(page.getByTestId('global-range-1M')).toHaveAttribute('aria-selected', 'true');
  const area = page.getByTestId('global-chart-area');
  await expect(area).toHaveAttribute('data-range', '1M');
  for (const r of ['1D', '1W', 'ALL', '1M'] as const) {
    const req = page.waitForRequest((q) => q.url().includes(`/catalog/global/history?range=${r}`));
    await page.getByTestId(`global-range-${r}`).click();
    await req;
    const expected = await api<Point[]>(request, `/catalog/global/history?range=${r}`);
    await expect(page.getByTestId('global-chart')).toHaveAttribute('data-point-count', String(expected.length));
    await expect(page.getByTestId('global-chart')).toHaveAttribute('data-last-cap', String(expected[expected.length - 1].totalMarketCapUsd));
    await expect(page.getByTestId('global-range-' + r)).toHaveAttribute('aria-selected', 'true');
  }
  expect((await api<Point[]>(request, '/catalog/global/history?range=1D')).length).toBe(49);

  // Crosshair tooltip: time in the user timezone + both values.
  const chart = page.getByTestId('global-chart');
  const box = (await chart.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
  await page.mouse.move(box.x + box.width / 2 + 5, box.y + box.height / 3);
  const tip = page.getByTestId('global-chart-tooltip');
  await expect(tip).toBeVisible();
  const ms = Number(await tip.getAttribute('data-time'));
  await expect(tip).toContainText(vi.dateTime(ms));
  await expect(page.getByTestId('global-chart-tooltip-cap')).toHaveText(vi.usd(Number(await tip.getAttribute('data-cap'))));
  await expect(page.getByTestId('global-chart-tooltip-volume')).toHaveText(vi.usd(Number(await tip.getAttribute('data-volume'))));

  // Fewer than 2 points: "Collecting data since <date>" (cache cleared, one snapshot from one job run).
  await request.post('/api/v1/test/sources/state', { data: { source: 'catalog', failing: false, clearCache: true } });
  await request.post('/api/v1/test/jobs/run', { data: { job: 'catalog-global' } });
  const snap = await api<Point[]>(request, '/catalog/global/history?range=ALL');
  expect(snap).toHaveLength(1);
  await page.reload();
  await expect(page.getByTestId('global-collecting')).toHaveText(`Đang thu thập dữ liệu từ ${vi.dateTime(snap[0].t).slice(0, 10)}`);
  await expect(card.getByTestId('global-chart')).toHaveCount(0);
  // The volume change is hidden while the API has no 24 h old snapshot.
  await expect(page.getByTestId('global-volume-change')).toHaveCount(0);
});

test('AC-OVW-03 stablecoin, dominance and derivatives cards', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.clock.install();
  const g = await api<Global>(request, '/catalog/global');
  const d = await api<Derivatives>(request, '/derivatives/summary');
  await page.goto('/markets/crypto');

  await expect(page.getByTestId('stable-cap')).toHaveText(vi.usd(g.stablecoinMarketCapUsd!));
  await expect(page.getByTestId('stable-change')).toHaveText(vi.percent(g.stablecoinChange24hPct!));

  // Dominance bar: BTC %, ETH %, Others % = 100 − BTC − ETH; widths proportional (±2 px).
  const others = 100 - g.btcDominance - g.ethDominance;
  await expect(page.getByTestId('dominance-label-btc')).toContainText(`${vi.decimal(g.btcDominance, 1)}%`);
  await expect(page.getByTestId('dominance-label-eth')).toContainText(`${vi.decimal(g.ethDominance, 1)}%`);
  await expect(page.getByTestId('dominance-label-others')).toContainText(`${vi.decimal(others, 1)}%`);
  const total = (await page.getByTestId('dominance-bar').boundingBox())!.width;
  for (const [id, pct] of [['btc', g.btcDominance], ['eth', g.ethDominance], ['others', others]] as const) {
    const w = (await page.getByTestId(`dominance-seg-${id}`).boundingBox())!.width;
    expect(Math.abs(w - (total * pct) / 100), `${id} segment`).toBeLessThanOrEqual(2);
  }

  // Derivatives card (Binance Futures).
  await expect(page.getByTestId('deriv-oi')).toHaveText(vi.usd(d.openInterestUsd));
  await expect(page.getByTestId('deriv-funding')).toHaveText(vi.funding(d.avgFundingRate));
  await expect(page.getByTestId('deriv-ls')).toHaveText(vi.decimal(d.longShortRatio.BTCUSDT, 2));
  await expect(page.getByTestId('deriv-liq')).toHaveText(vi.usd(0));
  await expect(page.getByTestId('deriv-liq-sampled')).toHaveText('(mẫu)'); // labelled as a sample

  // A mock liquidation appears in the 24h total after the card refetches (≤ 60 s, fake clock).
  await pushLiquidation(request, 'BTCUSDT', 'SELL', 1_000_000);
  await pushLiquidation(request, 'ETHUSDT', 'BUY', 250_000);
  await page.clock.runFor(61_000);
  await expect(page.getByTestId('deriv-liq')).toHaveText(vi.usd(1_250_000));
  await expect(page.getByTestId('deriv-liq-long')).toContainText(vi.usd(1_000_000));
  await expect(page.getByTestId('deriv-liq-short')).toContainText(vi.usd(250_000));
});

test('AC-OVW-04 top by market cap ranking table', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const coins = (await api<CatalogCoin[]>(request, '/catalog/coins?limit=10')).slice(0, 10);
  await page.goto('/markets/crypto');
  await waitLive(page, 'page-markets');
  const table = page.getByTestId('ranking-table');
  await expect(table).toHaveAttribute('data-rows', '10');
  const symbols = await api<{ symbol: string; pricePrecision: number }[]>(request, '/market/symbols');

  for (const c of coins) {
    const row = page.getByTestId(`ranking-table-row-${c.id}`);
    await expect(row).toContainText(c.name);
    await expect(row).toContainText(c.symbol);
    const price = c.binanceSymbol ? vi.price(c.priceUsd!, symbols.find((s) => s.symbol === c.binanceSymbol)!.pricePrecision) : vi.autoPrice(c.priceUsd!);
    await expect(page.getByTestId(`rank-price-${c.id}`)).toHaveText(price);
    await expect(page.getByTestId(`rank-change24h-${c.id}`)).toHaveText(vi.percent(c.change24hPct!));
    await expect(page.getByTestId(`rank-change7d-${c.id}`)).toHaveText(vi.percent(c.change7dPct!));
    await expect(page.getByTestId(`rank-cap-${c.id}`)).toHaveText(vi.usd(c.marketCapUsd!));
    await expect(page.getByTestId(`rank-volume-${c.id}`)).toHaveText(vi.usd(c.volume24hUsd!));
    // 7d sparkline from CoinGecko, colored by its own change.
    const spark = page.getByTestId(`rank-spark-${c.id}`);
    await expect(spark).toHaveAttribute('data-points', String(c.sparkline7d.length));
    const own = c.sparkline7d[c.sparkline7d.length - 1] - c.sparkline7d[0];
    await expect(spark).toHaveAttribute('data-direction', Math.abs(own / c.sparkline7d[0]) * 100 < 0.005 ? 'flat' : own > 0 ? 'up' : 'down');
    // Rows with a Binance pair link to the coin page; the others (USDT, USDC) are not links.
    if (c.binanceSymbol) await expect(row).toHaveAttribute('href', `/symbols/${c.binanceSymbol}`);
    else await expect(row).not.toHaveAttribute('href', /.*/);
  }
  expect(coins.some((c) => c.binanceSymbol === null)).toBe(true);
  expect(coins.map((c) => c.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

  // The Binance price is live: a tick on ETHUSDT changes the ETH row within 2 s.
  const deadline = Date.now() + 2000;
  await pushTick(request, 'ETHUSDT', 3888.5);
  await expect(page.getByTestId('rank-price-ethereum')).toHaveText(vi.price(3888.5), { timeout: left(deadline) });

  await expect(page.getByTestId('ranking-view-all')).toHaveAttribute('href', '/screener?sort=marketCap&dir=desc');
  await page.getByTestId('ranking-view-all').click();
  await expect(page).toHaveURL(/\/screener\?sort=marketCap&dir=desc$/);
});

test('AC-OVW-05 gainers, losers and collections', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const tickers = await api<Ticker[]>(request, '/market/tickers');
  const sorted = [...tickers].sort((a, b) => b.priceChangePercent - a.priceChangePercent);
  const gainers = sorted.slice(0, 5).map((t) => t.symbol);
  const losers = [...sorted].reverse().slice(0, 5).map((t) => t.symbol);
  await page.goto('/markets/crypto');
  await waitLive(page, 'page-markets');
  for (const [kind, list] of [['gainers', gainers], ['losers', losers]] as const) {
    const rows = page.locator(`[data-testid^="markets-${kind}-row-"]`);
    await expect(rows).toHaveCount(5);
    expect(await rows.evaluateAll((els, k) => els.map((e) => e.getAttribute('data-testid')!.replace(`markets-${k}-row-`, '')), kind)).toEqual(list);
    for (const s of list) await expect(page.getByTestId(`markets-${kind}-row-${s}`)).toHaveAttribute('href', `/symbols/${s}`);
  }
  // Live: a tick that makes DOGEUSDT the top mover reorders the gainers list.
  await pushTick(request, 'DOGEUSDT', 0.5);
  await expect(page.locator('[data-testid^="markets-gainers-row-"]').first()).toHaveAttribute('data-testid', 'markets-gainers-row-DOGEUSDT');

  // Collections: one pill per screener preset, each links to /screener?preset=<id>.
  const ids = ['all', 'large-cap', 'small-cap', 'most-traded', 'top-movers', 'near-52w-high', 'near-52w-low', 'oversold', 'overbought', 'high-oi', 'extreme-funding', 'big-liquidations', 'low-supply', 'most-expensive'];
  await expect(page.locator('[data-testid^="collection-"]')).toHaveCount(ids.length);
  for (const id of ids) await expect(page.getByTestId(`collection-${id}`)).toHaveAttribute('href', id === 'all' ? '/screener' : `/screener?preset=${id}`);
  await page.getByTestId('collection-oversold').click();
  await expect(page).toHaveURL(/\/screener\?preset=oversold$/);
  await expect(page.getByTestId('screener-title')).toHaveText('Quá bán');
});

test('AC-OVW-06 market cap breakdown and Fear & Greed chart', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const history = await api<Point[]>(request, '/catalog/global/history?range=1M');
  const last = history[history.length - 1];
  const fg = await api<{ current: { value: number }; history: unknown[] }>(request, '/sentiment/fear-greed?days=30');
  await page.goto('/markets/crypto');
  const chart = page.getByTestId('breakdown-chart');
  const expected = {
    total: last.totalMarketCapUsd,
    exBtc: last.totalMarketCapUsd * (1 - last.btcDominance / 100),
    alts: last.totalMarketCapUsd * (1 - (last.btcDominance + last.ethDominance) / 100),
  };
  await expect(page.getByTestId('breakdown-mode-total')).toHaveAttribute('aria-selected', 'true');
  for (const mode of ['total', 'exBtc', 'alts'] as const) {
    await page.getByTestId(`breakdown-mode-${mode}`).click();
    await expect(chart).toHaveAttribute('data-mode', mode);
    await expect(chart).toHaveAttribute('data-point-count', String(history.length));
    await expect.poll(async () => Number(await chart.getAttribute('data-last-value'))).toBeCloseTo(expected[mode], -2);
  }
  // Fear & Greed — 30 days: current value, translated class, guide lines at 25 and 75.
  const fgChart = page.getByTestId('fg-chart');
  await expect(fgChart).toHaveAttribute('data-point-count', String(fg.history.length));
  await expect(fgChart).toHaveAttribute('data-last-value', String(fg.current.value));
  await expect(fgChart).toHaveAttribute('data-guides', '25,75');
  await expect(page.getByTestId('fg-chart-value')).toHaveText(String(fg.current.value));
  await expect(page.getByTestId('fg-chart-class')).toHaveText('Sợ hãi tột độ');
  expect(fg.history).toHaveLength(30);

  // 7c: fewer than 2 history points → the same "Collecting data since" note as AC-OVW-02 (not "Temporarily unavailable").
  await request.post('/api/v1/test/sources/state', { data: { source: 'catalog', failing: false, clearCache: true } });
  await request.post('/api/v1/test/jobs/run', { data: { job: 'catalog-global' } });
  const snap = await api<Point[]>(request, '/catalog/global/history?range=1M');
  expect(snap).toHaveLength(1);
  await page.reload();
  await expect(page.getByTestId('breakdown-collecting')).toHaveText(`Đang thu thập dữ liệu từ ${vi.dateTime(snap[0].t).slice(0, 10)}`);
  await expect(page.getByTestId('breakdown-chart')).toHaveCount(0);
  await expect(page.getByTestId('breakdown-card').getByTestId('source-unavailable')).toHaveCount(0);
});

test('AC-OVW-07 home v2 widgets, menus, footer and search', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const fg = await api<{ current: { value: number }; yesterday: number; lastWeek: number }>(request, '/sentiment/fear-greed?days=30');
  const g = await api<Global>(request, '/catalog/global');
  await page.goto('/');
  await waitLive(page, 'page-home');

  // Existing sections stay; hero gets "View markets".
  await expect(page.getByTestId('home-open-chart')).toHaveAttribute('href', '/chart/BTCUSDT');
  await expect(page.getByTestId('home-view-markets')).toHaveAttribute('href', '/markets/crypto');
  await expect(page.getByTestId('home-summary')).toBeVisible();

  // Total market cap card: value, 24h %, 24h volume, chart with pills 1D / 1W / 1M (default 1M).
  await expect(page.getByTestId('global-cap')).toHaveText(vi.usd(g.totalMarketCapUsd));
  await expect(page.getByTestId('global-cap-change')).toHaveText(vi.percent(g.marketCapChange24hPct));
  await expect(page.getByTestId('global-volume')).toHaveText(vi.usd(g.totalVolumeUsd));
  await expect(page.locator('[data-testid^="global-range-"]')).toHaveCount(3);
  await expect(page.getByTestId('global-range-1M')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('global-chart')).toHaveAttribute('data-point-count', /^[1-9]\d*$/);

  // Gauge: value, needle angle = value / 100 × 180° (±1°), class, yesterday / last week.
  await expect(page.getByTestId('fg-value')).toHaveText(String(fg.current.value));
  await expect(page.getByTestId('fg-class')).toHaveText('Sợ hãi tột độ');
  await expect(page.getByTestId('fg-yesterday')).toHaveText(String(fg.yesterday));
  await expect(page.getByTestId('fg-lastweek')).toHaveText(String(fg.lastWeek));
  await expect(page.getByTestId('fg-compare')).toContainText('Hôm qua');
  const rotation = await page.getByTestId('fg-gauge-needle').evaluate((el) => {
    const m = new DOMMatrix(getComputedStyle(el).transform);
    return (Math.atan2(m.b, m.a) * 180) / Math.PI;
  });
  expect(Math.abs(rotation + 90 - (fg.current.value / 100) * 180)).toBeLessThanOrEqual(1);
  await expect(page.getByTestId('fg-gauge')).toHaveAttribute('data-angle', String((fg.current.value / 100) * 180));
  await expect(page.getByTestId('dominance-bar')).toBeVisible();

  // Movers: third tab "Trending" lists the catalog's trending pairs with live price and 24h %.
  await page.getByTestId('movers-tab-trending').click();
  const trending = await api<{ binanceSymbol: string }[]>(request, '/catalog/trending');
  expect(trending).toHaveLength(6);
  const tickers = await api<Ticker[]>(request, '/market/tickers');
  const rows = page.locator('[data-testid^="mover-row-"]');
  await expect(rows).toHaveCount(6);
  expect(await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.replace('mover-row-', '')))).toEqual(trending.map((t) => t.binanceSymbol));
  for (const t of trending) {
    const tk = tickers.find((x) => x.symbol === t.binanceSymbol)!;
    await expect(page.getByTestId(`mover-change-${t.binanceSymbol}`)).toHaveText(vi.percent(tk.priceChangePercent));
    await expect(page.getByTestId(`mover-row-${t.binanceSymbol}`)).toHaveAttribute('href', `/symbols/${t.binanceSymbol}`);
  }
  await pushTick(request, 'SOLUSDT', 150.25);
  await expect(page.getByTestId('mover-price-SOLUSDT')).toHaveText(vi.price(150.25));

  // Header: Markets mega-menu = Crypto overview, Screener, Heatmap; Products adds Screener and Heatmap.
  await page.getByTestId('nav-markets').click();
  await expect(page.getByTestId('nav-markets-panel').getByRole('link')).toHaveCount(3);
  await expect(page.getByTestId('nav-markets-crypto')).toHaveAttribute('href', '/markets/crypto');
  await expect(page.getByTestId('nav-markets-screener')).toHaveAttribute('href', '/screener');
  await expect(page.getByTestId('nav-markets-heatmap')).toHaveAttribute('href', '/heatmap');
  await page.getByTestId('nav-products').click();
  await expect(page.getByTestId('nav-screener')).toHaveAttribute('href', '/screener');
  await expect(page.getByTestId('nav-heatmap')).toHaveAttribute('href', '/heatmap');
  await page.keyboard.press('Escape');

  // Search dialog finds the three pages.
  for (const [query, id, href] of [['bộ lọc', 'screener', '/screener'], ['bản đồ nhiệt', 'heatmap', '/heatmap'], ['tổng quan crypto', 'crypto', '/markets/crypto']] as const) {
    await page.keyboard.press('Control+k');
    await page.getByTestId('search-input').fill(query);
    await expect(page.getByTestId(`search-result-page-${id}`)).toBeVisible();
    if (id === 'heatmap') {
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(new RegExp(`${href}$`));
      await page.goto('/');
    } else await page.keyboard.press('Escape');
  }

  // Footer: Markets column and an attribution line per source (external links open in a new tab).
  await expect(page.getByTestId('footer-col-markets')).toBeVisible();
  for (const [id, href] of [['markets-crypto', '/markets/crypto'], ['markets-screener', '/screener'], ['markets-heatmap', '/heatmap']]) await expect(page.getByTestId(`footer-link-${id}`)).toHaveAttribute('href', href);
  for (const [id, text] of [['coingecko', 'CoinGecko'], ['alternative', 'alternative.me'], ['binance-futures', 'Binance Futures']]) {
    await expect(page.getByTestId(`footer-attribution-${id}`)).toContainText(text);
    const link = page.getByTestId(`footer-link-${id}`);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  }
});
