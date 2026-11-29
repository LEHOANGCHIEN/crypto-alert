import { test, expect, type Page } from '@playwright/test';
import { EMA, MACD, RSI, SMA } from 'technicalindicators';
import { resetApp } from '../../helpers/reset';
import { expectNoSiteOverflow } from '../../helpers/overflow';
import { left, pushTick } from '../../helpers/market';
import { api, parseVi, vi, waitLive, type ScreenerRow } from '../../helpers/markets';

test.beforeEach(async ({ request }) => resetApp(request));

const RATING_VI: Record<string, string> = { STRONG_SELL: 'Bán mạnh', SELL: 'Bán', NEUTRAL: 'Trung lập', BUY: 'Mua', STRONG_BUY: 'Mua mạnh' };
const TAB_COLUMNS: Record<string, string[]> = {
  overview: ['coin', 'price', 'change24h', 'change7d', 'marketCap', 'volume24h', 'funding', 'rsi', 'techRating', 'category'],
  performance: ['coin', 'price', 'change24h', 'change7d', 'change30d', 'change1y', 'high52w', 'low52w', 'fromHigh52w'],
  technicals: ['coin', 'techRating', 'maRating', 'oscRating', 'rsi', 'sma50', 'sma200'],
  valuation: ['coin', 'marketCap', 'fdv', 'circulating', 'maxSupply', 'volMcap'],
  derivatives: ['coin', 'funding', 'openInterest', 'liquidations'],
};
type Screener = { rows: (ScreenerRow & { high52w: number | null; low52w: number | null })[]; updatedAt: string };

const rowSymbols = async (page: Page) =>
  page.locator('[data-testid^="screener-table-row-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.replace('screener-table-row-', '')));
const openScreener = async (page: Page, query = '') => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`/screener${query}`);
  await expect(page.getByTestId('screener-count')).toBeVisible();
};

test('AC-SCR-01 screener tabs, columns and live prices', async ({ page, request }) => {
  const { rows } = await api<Screener>(request, '/screener');
  expect(rows).toHaveLength(8);
  await openScreener(page);
  await waitLive(page, 'page-screener');

  // One row per row of GET /screener; result count; the page title is the "all" preset.
  await expect(page.getByTestId('screener-count')).toHaveText('8 kết quả');
  expect((await rowSymbols(page)).sort()).toEqual(rows.map((r) => r.symbol).sort());

  // The five tabs switch the column set.
  for (const [tab, cols] of Object.entries(TAB_COLUMNS)) {
    await page.getByTestId(`screener-tab-${tab}`).click();
    await expect(page.getByTestId(`screener-tab-${tab}`)).toHaveAttribute('aria-selected', 'true');
    const ids = await page.locator('[data-testid^="screener-table-th-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.replace('screener-table-th-', '')));
    expect(ids, tab).toEqual(cols);
    expect(await rowSymbols(page)).toHaveLength(8);
  }

  // Overview: values, "—" for null, translated ratings with their colors.
  await page.getByTestId('screener-tab-overview').click();
  const btc = rows.find((r) => r.symbol === 'BTCUSDT')!;
  await expect(page.getByTestId('scr-price-BTCUSDT')).toHaveText(vi.price(btc.lastPrice, 2));
  await expect(page.getByTestId('scr-change24h-BTCUSDT')).toHaveText(vi.percent(btc.change24hPct));
  await expect(page.getByTestId('scr-marketCap-BTCUSDT')).toHaveText(vi.usd(btc.marketCapUsd!));
  await expect(page.getByTestId('scr-funding-BTCUSDT')).toHaveText(vi.funding(btc.fundingRate!));
  await expect(page.getByTestId('screener-table-row-BTCUSDT').getByTestId('screener-table-cell-category')).toHaveText('—'); // null → "—"
  for (const r of rows) {
    const label = page.getByTestId(`scr-techRating-${r.symbol}`);
    await expect(label).toHaveText(RATING_VI[r.techRating!]);
    const color = await label.evaluate((e) => getComputedStyle(e).color);
    const ref = await page.evaluate((tok) => {
      const probe = document.createElement('span');
      probe.style.color = `var(${tok})`;
      document.body.append(probe);
      const c = getComputedStyle(probe).color;
      probe.remove();
      return c;
    }, r.techRating === 'BUY' || r.techRating === 'STRONG_BUY' ? '--color-accent' : r.techRating === 'NEUTRAL' ? '--color-text-muted' : '--color-down');
    expect(color, r.symbol).toBe(ref);
  }

  // A mock tick on ETHUSDT updates its price and 24h % within 2 s.
  const deadline = Date.now() + 2000;
  const t = await pushTick(request, 'ETHUSDT', 3999.99);
  await expect(page.getByTestId('scr-price-ETHUSDT')).toHaveText(vi.price(3999.99), { timeout: left(deadline) });
  await expect(page.getByTestId('scr-change24h-ETHUSDT')).toHaveText(vi.percent(t.priceChangePercent), { timeout: left(deadline) });

  // 7c: pairs below 100,000 USDT 24h quote volume are hidden by default; the toggle shows them (URL `liquidity=all`).
  await pushTick(request, 'ADAUSDT', 0.5, 50_000);
  await expect(page.getByTestId('screener-count')).toHaveText('7 kết quả · đã ẩn 1 cặp thanh khoản thấp');
  await expect(page.getByTestId('screener-table-row-ADAUSDT')).toHaveCount(0);
  await expect(page.getByTestId('screener-liquidity-toggle')).toHaveAttribute('aria-pressed', 'false');
  await page.getByTestId('screener-liquidity-toggle').click();
  await expect(page).toHaveURL(/liquidity=all/);
  await expect(page.getByTestId('screener-liquidity-toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('screener-count')).toHaveText('8 kết quả');
  await expect(page.getByTestId('screener-table-row-ADAUSDT')).toHaveCount(1);
  await page.reload();
  await expect(page.getByTestId('screener-count')).toHaveText('8 kết quả');
  await page.getByTestId('screener-liquidity-toggle').click();
  await expect(page).not.toHaveURL(/liquidity/);
  await expect(page.getByTestId('screener-count')).toHaveText('7 kết quả · đã ẩn 1 cặp thanh khoản thấp');

  // Clicking a row opens the coin page.
  await page.getByTestId('screener-table-row-SOLUSDT').click();
  await expect(page).toHaveURL(/\/coin\/SOLUSDT$/);

  // 390×844: the table scrolls inside its container (Coin column sticky), the page does not.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/screener');
  const table = page.getByTestId('screener-table');
  await expect(table).toBeVisible();
  await expectNoSiteOverflow(page, 'screener 390');
  const m = await table.evaluate((e) => ({ sw: e.scrollWidth, cw: e.clientWidth }));
  expect(m.sw).toBeGreaterThan(m.cw);
  const cell = page.getByTestId('screener-table-row-BTCUSDT').getByTestId('screener-table-cell-coin');
  const tbox = (await table.boundingBox())!;
  await table.evaluate((e) => (e.scrollLeft = 260));
  await expect.poll(async () => Math.abs((await cell.boundingBox())!.x - tbox.x)).toBeLessThanOrEqual(2);
});

test('AC-SCR-02 screener sorting and filters in the URL', async ({ page, request }) => {
  const { rows } = await api<Screener>(request, '/screener');
  await openScreener(page);
  const bySymbols = (cmp: (a: ScreenerRow, b: ScreenerRow) => number, list = rows) => [...list].sort(cmp).map((r) => r.symbol);

  // Sorting: first click descending, again ascending (arrow + aria-sort); state in the URL.
  const priceTh = page.locator('[role="columnheader"]', { has: page.getByTestId('screener-table-th-price') });
  await page.getByTestId('screener-table-th-price').click();
  await expect(priceTh).toHaveAttribute('aria-sort', 'descending');
  await expect(page).toHaveURL(/sort=price&dir=desc/);
  expect(await rowSymbols(page)).toEqual(bySymbols((a, b) => b.lastPrice - a.lastPrice));
  await page.getByTestId('screener-table-th-price').click();
  await expect(priceTh).toHaveAttribute('aria-sort', 'ascending');
  await expect(priceTh).toContainText('▲');
  await expect(page).toHaveURL(/sort=price&dir=asc/);
  expect(await rowSymbols(page)).toEqual(bySymbols((a, b) => a.lastPrice - b.lastPrice));
  await expect(page.getByTestId('screener-title')).toHaveText('Bộ lọc tùy chỉnh');

  // null values are always last (category: BTC and XRP have none), in both directions.
  const withCat = rows.filter((r) => r.category !== null).map((r) => r.symbol);
  for (const dir of ['desc', 'asc']) {
    await page.goto(`/screener?sort=category&dir=${dir}`);
    const order = await rowSymbols(page);
    expect(order.slice(0, withCat.length).sort()).toEqual([...withCat].sort());
    expect(order.slice(withCat.length).sort()).toEqual(['BTCUSDT', 'XRPUSDT']);
  }

  // Filter chips; an active chip shows its value and a × button; the count follows.
  await page.goto('/screener');
  const apply = async (chip: string, option: string) => {
    await page.getByTestId(`chip-${chip}-button`).click();
    await page.getByTestId(`chip-${chip}-option-${option}`).click();
  };
  const expectFiltered = async (pred: (r: ScreenerRow) => boolean, label: string) => {
    const expected = rows.filter(pred).map((r) => r.symbol).sort();
    await expect(page.getByTestId('screener-count'), label).toHaveText(`${expected.length} kết quả`);
    expect((await rowSymbols(page)).sort(), label).toEqual(expected);
  };
  await apply('cap', 'gt10b');
  await expect(page.getByTestId('chip-cap')).toHaveAttribute('data-active', 'true');
  await expect(page.getByTestId('chip-cap-button')).toContainText('> 10 tỷ');
  await expectFiltered((r) => (r.marketCapUsd ?? 0) > 10e9, 'cap');
  await apply('ch24', 'gt0');
  await expectFiltered((r) => (r.marketCapUsd ?? 0) > 10e9 && r.change24hPct > 0, 'cap+24h');
  await page.getByTestId('chip-ch24-remove').click(); // × removes the filter
  await expect(page.getByTestId('chip-ch24')).toHaveAttribute('data-active', 'false');
  await expectFiltered((r) => (r.marketCapUsd ?? 0) > 10e9, 'after remove');
  await page.getByTestId('chip-cap-remove').click();
  await apply('price', 'lt1');
  await expectFiltered((r) => r.lastPrice < 1, 'price');
  await page.getByTestId('chip-price-remove').click();
  await apply('vol', 'gt100m');
  await expectFiltered((r) => r.quoteVolume > 100e6, 'volume');
  await page.getByTestId('chip-vol-remove').click();
  await apply('rsi', 'lt30');
  await expectFiltered((r) => r.rsi14 !== null && r.rsi14 < 30, 'rsi');
  await page.getByTestId('chip-rsi-remove').click();
  await apply('funding', 'lt0');
  await expectFiltered((r) => r.fundingRate !== null && r.fundingRate < 0, 'funding');
  await page.getByTestId('chip-funding-remove').click();
  await apply('ch7d', 'gt5');
  await expectFiltered((r) => r.change7dPct !== null && r.change7dPct > 5, '7d');
  await page.getByTestId('chip-ch7d-remove').click();

  // Multi-select chips: tech rating and category.
  await page.getByTestId('chip-rating-button').click();
  await page.getByTestId('chip-rating-option-BUY').click();
  await page.getByTestId('chip-rating-option-STRONG_BUY').click();
  await page.keyboard.press('Escape');
  await expectFiltered((r) => r.techRating === 'BUY' || r.techRating === 'STRONG_BUY', 'rating');
  await page.getByTestId('chip-cat-button').click();
  await page.getByTestId('chip-cat-option-layer-1').click();
  await page.keyboard.press('Escape');
  await expectFiltered((r) => (r.techRating === 'BUY' || r.techRating === 'STRONG_BUY') && r.category === 'layer-1', 'rating+category');

  // Filters live in the URL: reload and back/forward restore them.
  const url = page.url();
  expect(url).toMatch(/rating=BUY%2CSTRONG_BUY|rating=BUY,STRONG_BUY/);
  expect(url).toContain('cat=layer-1');
  await page.reload();
  await expect(page.getByTestId('chip-rating')).toHaveAttribute('data-active', 'true');
  await expect(page.getByTestId('chip-cat')).toHaveAttribute('data-active', 'true');
  await expectFiltered((r) => (r.techRating === 'BUY' || r.techRating === 'STRONG_BUY') && r.category === 'layer-1', 'after reload');
  await page.goBack();
  await expect(page.getByTestId('chip-cat')).toHaveAttribute('data-active', 'false');
  await expectFiltered((r) => r.techRating === 'BUY' || r.techRating === 'STRONG_BUY', 'after back');
  await page.goForward();
  await expect(page.getByTestId('chip-cat')).toHaveAttribute('data-active', 'true');

  // No match → translated empty state with "Clear filters".
  await page.goto('/screener?cap=lt100m');
  await expect(page.getByTestId('screener-empty')).toContainText('Không có coin nào khớp');
  await expect(page.getByTestId('screener-count')).toHaveText('0 kết quả');
  await page.getByTestId('screener-clear').click();
  await expect(page.getByTestId('screener-count')).toHaveText('8 kết quả');
  await expect(page.getByTestId('chip-cap')).toHaveAttribute('data-active', 'false');
  // 7c: filters and presets work on the visible set; `liquidity=all` stays in the URL next to them.
  await pushTick(request, 'ADAUSDT', 0.5, 50_000);
  // (GET /screener is cached for 30 s, so the expectation comes from the rows read at the start of the test.)
  const visibleCheap = rows.filter((r) => r.symbol !== 'ADAUSDT' && r.lastPrice < 1).map((r) => r.symbol).sort();
  const allCheap = [...visibleCheap, 'ADAUSDT'].sort();
  expect(rows.find((r) => r.symbol === 'ADAUSDT')!.lastPrice).toBeLessThan(1);
  await page.goto('/screener?price=lt1');
  await expect(page.getByTestId('screener-count')).toHaveText(`${visibleCheap.length} kết quả · đã ẩn 1 cặp thanh khoản thấp`);
  expect((await rowSymbols(page)).sort()).toEqual(visibleCheap);
  await page.getByTestId('screener-liquidity-toggle').click();
  await expect(page).toHaveURL(/price=lt1/);
  await expect(page).toHaveURL(/liquidity=all/);
  await expect(page.getByTestId('screener-count')).toHaveText(`${allCheap.length} kết quả`);
  expect((await rowSymbols(page)).sort()).toEqual(allCheap);
  await page.goto('/screener?preset=most-traded&liquidity=all');
  await expect(page.getByTestId('page-screener')).toHaveAttribute('data-preset', 'most-traded');
  await expect(page.getByTestId('screener-count')).toHaveText('8 kết quả');
});

test('AC-SCR-03 screener presets', async ({ page, request }) => {
  const { rows } = await api<Screener>(request, '/screener');
  await openScreener(page);
  const NAMES: Record<string, string> = {
    all: 'Tất cả coin', 'large-cap': 'Vốn hóa lớn', 'small-cap': 'Vốn hóa nhỏ', 'most-traded': 'Giao dịch nhiều nhất', 'top-movers': 'Biến động mạnh nhất',
    'near-52w-high': 'Gần đỉnh 52 tuần', 'near-52w-low': 'Gần đáy 52 tuần', oversold: 'Quá bán', overbought: 'Quá mua', 'high-oi': 'Open interest cao',
    'extreme-funding': 'Funding cực đoan', 'big-liquidations': 'Thanh lý lớn', 'low-supply': 'Cung thấp nhất', 'most-expensive': 'Đắt nhất',
  };
  await expect(page.getByTestId('screener-title')).toHaveText(NAMES.all);

  // The dropdown lists the 14 presets; choosing one sets its filters/sort and names the screen.
  await page.getByTestId('screener-title-menu').click();
  await expect(page.getByTestId('screener-title-menu-menu').getByRole('menuitem')).toHaveCount(14);
  await page.keyboard.press('Escape');
  const choose = async (id: string) => {
    await page.getByTestId('screener-title-menu').click();
    await page.getByTestId(`screener-title-menu-item-${id}`).click();
    await expect(page.getByTestId('screener-title')).toHaveText(NAMES[id]);
    await expect(page.getByTestId('screener-title-menu-menu')).toHaveCount(0);
  };
  await choose('large-cap');
  await expect(page).toHaveURL(/preset=large-cap/);
  expect(await rowSymbols(page)).toEqual(rows.filter((r) => (r.marketCapUsd ?? 0) > 10e9).sort((a, b) => b.marketCapUsd! - a.marketCapUsd!).map((r) => r.symbol));
  expect(await rowSymbols(page)).toEqual(['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT', 'ADAUSDT']);
  await choose('oversold');
  expect(await rowSymbols(page)).toEqual(['ADAUSDT']);
  await choose('extreme-funding');
  expect(await rowSymbols(page)).toEqual(['DOGEUSDT', 'SOLUSDT']); // |funding| ≥ 0.05 %, sorted by |funding|
  await choose('overbought');
  expect(await rowSymbols(page)).toEqual(['SOLUSDT']);
  await choose('small-cap');
  expect(await rowSymbols(page)).toEqual([]);
  await choose('most-traded');
  expect(await rowSymbols(page)).toEqual([...rows].sort((a, b) => b.quoteVolume - a.quoteVolume).map((r) => r.symbol));
  await choose('most-expensive');
  expect(await rowSymbols(page)).toEqual([...rows].sort((a, b) => b.lastPrice - a.lastPrice).map((r) => r.symbol));
  await choose('top-movers');
  expect(await rowSymbols(page)).toEqual([...rows].sort((a, b) => Math.abs(b.change24hPct) - Math.abs(a.change24hPct)).map((r) => r.symbol));
  for (const id of ['near-52w-high', 'near-52w-low', 'high-oi', 'big-liquidations', 'low-supply']) await choose(id);

  // Presets work from the URL and from the overview collections; changing a filter or the sort afterwards removes
  // the preset and the title becomes "Custom screen".
  await page.goto('/screener?preset=oversold');
  await expect(page.getByTestId('screener-title')).toHaveText('Quá bán');
  await expect(page.getByTestId('chip-rsi')).toHaveAttribute('data-active', 'true');
  await page.getByTestId('chip-cap-button').click();
  await page.getByTestId('chip-cap-option-gt10b').click();
  await expect(page.getByTestId('screener-title')).toHaveText('Bộ lọc tùy chỉnh');
  await expect(page).not.toHaveURL(/preset=/);
  await expect(page.getByTestId('chip-rsi')).toHaveAttribute('data-active', 'true'); // its filters stay
  await page.goto('/screener?preset=large-cap');
  await page.getByTestId('screener-table-th-price').click();
  await expect(page.getByTestId('screener-title')).toHaveText('Bộ lọc tùy chỉnh');
  await expect(page).not.toHaveURL(/preset=/);
});

test('AC-SCR-04 indicator values and ratings', async ({ page, request }) => {
  await openScreener(page);
  await page.getByTestId('screener-tab-technicals').click();
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const label = (s: number) => (s <= -0.5 ? 'STRONG_SELL' : s <= -0.1 ? 'SELL' : s < 0.1 ? 'NEUTRAL' : s < 0.5 ? 'BUY' : 'STRONG_BUY');
  for (const symbol of ['BTCUSDT', 'ETHUSDT']) {
    const klines = await api<{ close: number }[]>(request, `/market/klines?symbol=${symbol}&interval=1d&limit=365`);
    const closes = klines.map((k) => k.close);
    expect(closes.length).toBeGreaterThanOrEqual(200);
    const last = closes[closes.length - 1];
    const rsi = RSI.calculate({ period: 14, values: closes }).pop()!;
    const sma = (n: number) => SMA.calculate({ period: n, values: closes }).pop()!;
    // SPEC §4.2 computed independently from the same candles.
    const ma: number[] = [];
    for (const n of [10, 20, 30, 50, 100, 200]) {
      ma.push(Math.sign(last - sma(n)));
      ma.push(Math.sign(last - EMA.calculate({ period: n, values: closes }).pop()!));
    }
    const m = MACD.calculate({ values: closes, fastPeriod: 12, slowPeriod: 26, signalPeriod: 9, SimpleMAOscillator: false, SimpleMASignal: false }).pop()!;
    const osc = [rsi < 30 ? 1 : rsi > 70 ? -1 : 0, Math.sign(m.MACD! - m.signal!), Math.sign(last - closes[closes.length - 11])];
    const maScore = mean(ma);
    const oscScore = mean(osc);

    const num = async (id: string) => parseVi((await page.getByTestId(`scr-${id}-${symbol}`).innerText()).trim());
    expect(Math.abs((await num('rsi')) - rsi)).toBeLessThanOrEqual(0.01);
    expect(Math.abs((await num('sma50')) - sma(50))).toBeLessThanOrEqual(0.01);
    expect(Math.abs((await num('sma200')) - sma(200))).toBeLessThanOrEqual(0.01);
    await expect(page.getByTestId(`scr-techRating-${symbol}`)).toHaveText(RATING_VI[label((maScore + oscScore) / 2)]);
    await expect(page.getByTestId(`scr-maRating-${symbol}`)).toHaveText(RATING_VI[label(maScore)]);
    await expect(page.getByTestId(`scr-oscRating-${symbol}`)).toHaveText(RATING_VI[label(oscScore)]);
  }
});
