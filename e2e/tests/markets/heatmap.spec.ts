import { test, expect, type Page } from '@playwright/test';
import { resetApp } from '../../helpers/reset';
import { chooseTheme } from '../../helpers/theme';
import { expectNoSiteOverflow } from '../../helpers/overflow';
import { left, pushTick } from '../../helpers/market';
import { api, vi, waitLive, type CatalogCoin, type Ticker } from '../../helpers/markets';

test.beforeEach(async ({ request }) => resetApp(request));

const BUCKETS = ['down-3', 'down-2', 'down-1', 'neutral', 'up-1', 'up-2', 'up-3'] as const;
/** ≤ −5, (−5, −2], (−2, −0.1], (−0.1, 0.1), [0.1, 2), [2, 5), ≥ 5 % (AC-HEAT-01). */
const bucketOf = (p: number | null): string => (p === null ? 'neutral' : p <= -5 ? 'down-3' : p <= -2 ? 'down-2' : p <= -0.1 ? 'down-1' : p < 0.1 ? 'neutral' : p < 2 ? 'up-1' : p < 5 ? 'up-2' : 'up-3');

const lum = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const open = async (page: Page, query = '') => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/heatmap${query}`);
  await waitLive(page, 'page-heatmap');
  await expect(page.getByTestId('heatmap-area')).toHaveAttribute('data-tiles', /^[1-9]/);
};
const tile = (page: Page, symbol: string) => page.getByTestId(`heat-tile-${symbol}`);
const area = async (page: Page, symbol: string) => {
  const b = (await tile(page, symbol).boundingBox())!;
  return b.width * b.height;
};

async function coinsWithChanges(request: Parameters<typeof api>[0], color: '24h' | '7d') {
  const coins = await api<CatalogCoin[]>(request, '/catalog/coins?limit=50');
  const tickers = await api<Ticker[]>(request, '/market/tickers');
  return coins.slice(0, 50).map((c) => {
    const tk = c.binanceSymbol ? tickers.find((t) => t.symbol === c.binanceSymbol) : undefined;
    return { c, change: color === '24h' ? (tk?.priceChangePercent ?? c.change24hPct) : c.change7dPct };
  });
}

test('AC-HEAT-01 heatmap treemap area and colours', async ({ page, request }) => {
  const items = await coinsWithChanges(request, '24h');
  const coins = items.map((i) => i.c);
  expect(coins).toHaveLength(50);
  await open(page);

  // Squarified treemap of the first 50 coins; tile area ∝ market cap (BTC/ETH ratio within ±3 %).
  await expect(page.getByTestId('heatmap-area')).toHaveAttribute('data-tiles', '50');
  const btc = coins.find((c) => c.symbol === 'BTC')!;
  const eth = coins.find((c) => c.symbol === 'ETH')!;
  const ratio = (await area(page, 'BTC')) / (await area(page, 'ETH'));
  expect(Math.abs(ratio / (btc.marketCapUsd! / eth.marketCapUsd!) - 1)).toBeLessThanOrEqual(0.03);

  // Colour = bucket of the colour metric; the legend lists the buckets.
  for (const { c, change } of items) await expect(tile(page, c.symbol)).toHaveAttribute('data-bucket', bucketOf(change));
  for (const b of BUCKETS) await expect(page.getByTestId(`heat-legend-${b}`)).toBeVisible();
  expect(new Set(items.map((i) => bucketOf(i.change))).size).toBeGreaterThanOrEqual(5);

  // Label = symbol + signed %; hidden when the tile is smaller than 48×28 px (the tooltip still works).
  await expect(tile(page, 'BTC')).toContainText('BTC');
  await expect(tile(page, 'BTC')).toContainText(vi.percent(items.find((i) => i.c.symbol === 'BTC')!.change!));
  let hidden = 0;
  for (const { c } of items) {
    const t = tile(page, c.symbol);
    const b = (await t.boundingBox())!;
    const visible = b.width >= 48 && b.height >= 28;
    await expect(t).toHaveAttribute('data-label', String(visible));
    if (!visible) {
      hidden++;
      await expect(t).toHaveText('');
      await t.hover();
      await expect(page.getByTestId('heat-tooltip')).toBeVisible();
    }
  }
  expect(hidden).toBeGreaterThan(0);

  // Live 24h change for coins with a pair: a tick that moves ETH into another bucket recolours its tile within 2 s.
  await expect(tile(page, 'ETH')).toHaveAttribute('data-bucket', 'up-2');
  const deadline = Date.now() + 2000;
  await pushTick(request, 'ETHUSDT', 3000); // 24h open is 3400 → −11.8 %
  await expect(tile(page, 'ETH')).toHaveAttribute('data-bucket', 'down-3', { timeout: left(deadline) });

  // Label contrast ≥ 4.5:1 on every heat colour in both themes (tokens read from the computed styles).
  for (const theme of ['dark', 'light']) {
    if ((await page.locator('html').getAttribute('data-theme')) !== theme) await chooseTheme(page, theme as 'dark' | 'light', '/heatmap');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const colors = await page.evaluate((buckets) => {
      const cs = getComputedStyle(document.documentElement);
      return { text: cs.getPropertyValue('--color-text').trim(), heat: Object.fromEntries(buckets.map((b) => [b, cs.getPropertyValue(`--color-heat-${b}`).trim()])) };
    }, [...BUCKETS]);
    for (const b of BUCKETS) expect(contrast(colors.text, colors.heat[b]), `${theme} ${b}`).toBeGreaterThanOrEqual(4.5);
    // …and the rendered tile really uses the token as its background and the text token as its label colour.
    const t = tile(page, 'BTC');
    await expect(t).toHaveAttribute('data-bucket', /.+/);
    const bucket = (await t.getAttribute('data-bucket'))!;
    const probe = await page.evaluate((tok) => {
      const p = document.createElement('span');
      p.style.color = `var(${tok})`;
      document.body.append(p);
      const c = getComputedStyle(p).color;
      p.remove();
      return c;
    }, `--color-heat-${bucket}`);
    expect(await t.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(probe);
  }
});

test('AC-HEAT-02 heatmap options, tooltip and links', async ({ page, request }) => {
  const coins = await api<CatalogCoin[]>(request, '/catalog/coins?limit=50');
  await open(page);
  expect(await page.getByTestId('heatmap-area').getAttribute('data-width')).not.toBe('0');

  // Defaults; options are in the URL and restored on reload.
  await expect(page.getByTestId('page-heatmap')).toHaveAttribute('data-size', 'marketCap');
  await expect(page.getByTestId('page-heatmap')).toHaveAttribute('data-color', '24h');
  await expect(page.getByTestId('page-heatmap')).toHaveAttribute('data-group', 'none');
  await page.getByTestId('heatmap-size').click();
  await page.getByTestId('heatmap-size-item-volume').click();
  await expect(page).toHaveURL(/size=volume/);
  const btc = coins.find((c) => c.symbol === 'BTC')!;
  const eth = coins.find((c) => c.symbol === 'ETH')!;
  await expect.poll(async () => (await area(page, 'BTC')) / (await area(page, 'ETH'))).toBeGreaterThan((btc.volume24hUsd! / eth.volume24hUsd!) * 0.97);
  expect((await area(page, 'BTC')) / (await area(page, 'ETH'))).toBeLessThan((btc.volume24hUsd! / eth.volume24hUsd!) * 1.03);
  await page.getByTestId('heatmap-color').click();
  await page.getByTestId('heatmap-color-item-7d').click();
  await expect(page).toHaveURL(/color=7d/);
  const sol = coins.find((c) => c.symbol === 'SOL')!;
  await expect(tile(page, 'SOL')).toHaveAttribute('data-bucket', bucketOf(sol.change7dPct));
  await expect(tile(page, 'BTC')).toHaveAttribute('data-bucket', bucketOf(btc.change7dPct));
  await page.getByTestId('heatmap-group').click();
  await page.getByTestId('heatmap-group-item-category').click();
  await expect(page).toHaveURL(/group=category/);
  // Grouped: labelled category blocks; coins without a category are in "Other".
  await expect(page.getByTestId('heat-group-layer-1')).toHaveText('Layer 1');
  await expect(page.getByTestId('heat-group-meme')).toHaveText('Meme');
  await expect(page.getByTestId('heat-group-other')).toHaveText('Khác');
  const g = (await page.getByTestId('heat-group-other').boundingBox())!;
  const bt = (await tile(page, 'BTC').boundingBox())!; // BTC has no category
  expect(bt.x).toBeGreaterThanOrEqual(g.x - 1);
  expect(bt.y).toBeGreaterThanOrEqual(g.y + 22 - 1);
  await page.reload();
  await waitLive(page, 'page-heatmap');
  await expect(page.getByTestId('page-heatmap')).toHaveAttribute('data-size', 'volume');
  await expect(page.getByTestId('page-heatmap')).toHaveAttribute('data-color', '7d');
  await expect(page.getByTestId('page-heatmap')).toHaveAttribute('data-group', 'category');
  await expect(page.getByTestId('heatmap-size-value')).toHaveText('Khối lượng 24h');
  await expect(page.getByTestId('heatmap-group-value')).toHaveText('Danh mục');

  // Tooltip on hover and on keyboard focus: name, price, change, market cap, volume.
  await page.goto('/heatmap');
  await waitLive(page, 'page-heatmap');
  const tickers = await api<Ticker[]>(request, '/market/tickers');
  const btcTicker = tickers.find((t) => t.symbol === 'BTCUSDT')!;
  await expect(tile(page, 'BTC')).toBeVisible();
  await tile(page, 'BTC').hover();
  const tip = page.getByTestId('heat-tooltip');
  await expect(tip).toBeVisible();
  await expect(tip).toContainText('Bitcoin');
  await expect(page.getByTestId('heat-tip-price')).toHaveText(vi.price(btcTicker.lastPrice));
  await expect(page.getByTestId('heat-tip-change')).toHaveText(vi.percent(btcTicker.priceChangePercent));
  await expect(page.getByTestId('heat-tip-cap')).toHaveText(vi.usd(btc.marketCapUsd!));
  await expect(page.getByTestId('heat-tip-volume')).toHaveText(vi.usd(btc.volume24hUsd!));
  await page.mouse.move(2, 2);
  await expect(tip).toHaveCount(0);
  await tile(page, 'ETH').focus();
  await expect(tip).toBeVisible();
  await expect(tip).toContainText('Ethereum');
  await page.keyboard.press('Tab');
  await expect(tip).not.toContainText('Ethereum');

  // Enter / click on a tile with a Binance pair opens the coin page; tiles without a pair are not links.
  const usdt = tile(page, 'USDT');
  expect(await usdt.evaluate((e) => e.tagName)).toBe('DIV');
  await expect(usdt).not.toHaveAttribute('href', /.*/);
  expect(await tile(page, 'BTC').evaluate((e) => e.tagName)).toBe('A');
  await tile(page, 'BTC').focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/symbols\/BTCUSDT$/);
  await page.goto('/heatmap');
  await expect(page.getByTestId('page-heatmap')).toBeVisible();
  await tile(page, 'ETH').click();
  await expect(page).toHaveURL(/\/symbols\/ETHUSDT$/);

  // 390×844: fills the width, no horizontal scroll.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/heatmap');
  await expect(page.getByTestId('heatmap-area')).toHaveAttribute('data-tiles', /^[1-9]/);
  await expectNoSiteOverflow(page, 'heatmap 390');
  const a = (await page.getByTestId('heatmap-area').boundingBox())!;
  expect(a.width).toBeGreaterThanOrEqual(390 - 32 - 1);
  expect(a.width).toBeLessThanOrEqual(390);
});
