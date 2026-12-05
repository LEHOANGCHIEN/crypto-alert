import { test, expect, type APIRequestContext } from '@playwright/test';
import { resetApp } from '../../helpers/reset';
import { setLanguage } from '../../helpers/lang';
import { expectNoSiteOverflow } from '../../helpers/overflow';
import { loginViaUi } from '../../helpers/auth';
import { ideaIds, storeIdeas } from '../../helpers/community';
import { FIXTURES, newsRows, prepareNews } from '../../helpers/news';
import { left, pushTick, viPrice, type Candle, type Ticker } from '../../helpers/market';

test.beforeEach(async ({ request }) => resetApp(request));

const SUMMARY = ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT'];
const NAMES: Record<string, string> = { BTCUSDT: 'Bitcoin', ETHUSDT: 'Ethereum', BNBUSDT: 'BNB', SOLUSDT: 'Solana' };

const api = async <T>(request: APIRequestContext, path: string): Promise<T> =>
  ((await (await request.get(`/api/v1${path}`)).json()) as { data: T }).data;

const viPercent = (v: number): string => {
  const abs = Math.abs(v).toFixed(2).replace('.', ',');
  return abs === '0,00' ? '0,00%' : `${v > 0 ? '+' : '−'}${abs}%`;
};
const direction = (v: number): 'up' | 'down' | 'flat' => (Number(Math.abs(v).toFixed(2)) === 0 ? 'flat' : v > 0 ? 'up' : 'down');
const colorClass = { up: /text-up/, down: /text-down/, flat: /text-text-muted/ } as const;

test('AC-SITE-01 home shows hero, market summary and movers', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await prepareNews(request);
  const ideas = await storeIdeas('demo', Array.from({ length: 7 }, (_, i) => ({ title: `Nhận định thị trường số ${i}`, minutesAgo: i + 1 })));
  const klineRequests: string[] = [];
  page.on('request', (r) => {
    if (/\/api\/v1\/market\/klines\?/.test(r.url())) klineRequests.push(r.url());
  });

  const tickers = await api<Ticker[]>(request, '/market/tickers');
  const symbols = await api<{ symbol: string; pricePrecision: number }[]>(request, '/market/symbols');
  const precision = (s: string) => symbols.find((x) => x.symbol === s)!.pricePrecision;

  await page.goto('/');
  await expect(page.getByTestId('page-home')).toBeVisible();

  // Hero (full-screen, AC-SITE-07): translated headline, "Open Supercharts" → /chart/BTCUSDT; no subline, no search field (search stays in the header).
  await expect(page.getByTestId('home-title')).toHaveText('Nắm rõ thị trường trước khi quyết định');
  await expect(page.getByTestId('home-search')).toHaveCount(0);
  await expect(page.getByTestId('home-open-chart')).toHaveText('Mở siêu biểu đồ');
  await expect(page.getByTestId('home-open-chart')).toHaveAttribute('href', '/chart/BTCUSDT');

  // Market summary: cards for BTC, ETH, BNB, SOL in this order, with avatar-less name, pair, price, change, sparkline.
  const cards = page.locator('[data-testid^="summary-card-"]');
  await expect(cards).toHaveCount(4);
  expect(await cards.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))).toEqual(SUMMARY.map((s) => `summary-card-${s}`));
  for (const s of SUMMARY) {
    const t = tickers.find((x) => x.symbol === s)!;
    const card = page.getByTestId(`summary-card-${s}`);
    await expect(page.getByTestId(`summary-name-${s}`)).toHaveText(NAMES[s]!);
    await expect(card).toContainText(s);
    await expect(card.getByTestId(`summary-avatar-${s}`)).toHaveText(s.charAt(0)); // coin avatar (first letter of the base asset)
    await expect(page.getByTestId(`summary-price-${s}`)).toHaveText(viPrice(t.lastPrice, precision(s)));
    await expect(page.getByTestId(`summary-change-${s}`)).toHaveText(viPercent(t.priceChangePercent));
    await expect(page.getByTestId(`summary-change-${s}`)).toHaveClass(colorClass[direction(t.priceChangePercent)]);
    await expect(card).toHaveAttribute('href', `/symbols/${s}`);

    // Sparkline: 24 hourly candles, colored by its own change (last close vs first close of those candles).
    const candles = await api<Candle[]>(request, `/market/klines?symbol=${s}&interval=1h&limit=24`);
    const own = ((candles.at(-1)!.close - candles[0]!.close) / candles[0]!.close) * 100;
    await expect(page.getByTestId(`summary-spark-${s}`)).toHaveAttribute('data-points', '24');
    await expect(page.getByTestId(`summary-spark-${s}`)).toHaveAttribute('data-direction', direction(own));
    // One klines request per card: interval 1h, limit 24.
    const mine = klineRequests.filter((u) => new URL(u).searchParams.get('symbol') === s && new URL(u).searchParams.get('limit') === '24');
    expect(mine.length, s).toBe(1);
    expect(new URL(mine[0]!).searchParams.get('interval')).toBe('1h');
  }

  // Movers: Gainers (default) = top 6 by 24h change % descending; Losers = ascending; rows link to /symbols/<SYMBOL>.
  const order = (kind: 'gainers' | 'losers') =>
    tickers
      .map((t, i) => ({ t, i }))
      .sort((a, b) => (kind === 'gainers' ? -1 : 1) * (a.t.priceChangePercent - b.t.priceChangePercent) || a.i - b.i)
      .slice(0, 6)
      .map((x) => x.t);
  const rows = page.locator('[data-testid^="mover-row-"]');
  await expect(page.getByTestId('movers-tab-gainers')).toHaveAttribute('aria-selected', 'true');
  await expect(rows).toHaveCount(6);
  expect(await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))).toEqual(order('gainers').map((t) => `mover-row-${t.symbol}`));
  await page.getByTestId('movers-tab-losers').click();
  await expect(page.getByTestId('movers-tab-losers')).toHaveAttribute('aria-selected', 'true');
  await expect(rows.first()).toHaveAttribute('data-testid', `mover-row-${order('losers')[0]!.symbol}`);
  expect(await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))).toEqual(order('losers').map((t) => `mover-row-${t.symbol}`));
  for (const t of order('losers')) {
    await expect(page.getByTestId(`mover-row-${t.symbol}`)).toHaveAttribute('href', `/symbols/${t.symbol}`);
    await expect(page.getByTestId(`mover-change-${t.symbol}`)).toHaveText(viPercent(t.priceChangePercent));
  }

  // Community ideas (7e): 6 cards in the card layout of AC-COMM-04 (nobody liked one yet, so the newest are first).
  const community = page.getByTestId('home-ideas');
  await expect(community.locator('h2')).toContainText('Ý tưởng cộng đồng');
  await expect.poll(() => ideaIds(community)).toEqual(ideas.slice(0, 6));
  for (const [i, id] of ideas.slice(0, 6).entries()) {
    const card = community.getByTestId(`idea-card-${id}`);
    await expect(card.getByTestId('idea-card-title')).toHaveText(`Nhận định thị trường số ${i}`);
    for (const part of ['idea-image', 'community-symbol', 'idea-direction', 'author-link', 'idea-card-likes', 'idea-card-comments']) await expect(card.getByTestId(part)).toBeVisible();
  }

  // Latest news (7d): the 6 newest articles in the item layout of AC-NEWS-01.
  const news = page.getByTestId('home-news');
  await expect(news.locator('h2')).toContainText('Tin mới');
  await expect(newsRows(news)).toHaveCount(6);
  for (const [i, fixture] of FIXTURES.slice(0, 6).entries()) {
    const row = newsRows(news).nth(i);
    await expect(row.getByTestId('news-headline')).toHaveText(`[vi] ${fixture.title}`);
    await expect(row.getByTestId('news-original-title')).toHaveText(fixture.title);
    for (const id of ['news-source', 'news-time', 'news-sentiment', 'news-summary-text', 'news-ai-label']) await expect(row.getByTestId(id)).toBeVisible();
  }

  // No placeholder or sample data from the mockup anywhere on the page.
  const text = (await page.getByTestId('page-home').innerText()).toLowerCase();
  for (const sample of ['lorem', 'minhtrader', 'cointelegraph', 'zecusdt', 'fetusdt', '59.933']) expect(text).not.toContain(sample);

  // A mock tick on ETHUSDT updates its card price within 2 s (wait for the live subscription first).
  await expect(page.getByTestId('page-home')).toHaveAttribute('data-live', 'true');
  const price = (tickers.find((x) => x.symbol === 'ETHUSDT')!.lastPrice * 1.07);
  const deadline = Date.now() + 2000;
  await pushTick(request, 'ETHUSDT', price);
  await expect(page.getByTestId('summary-price-ETHUSDT')).toHaveText(viPrice(price, precision('ETHUSDT')), { timeout: left(deadline) });

  // English: translated tabs and headline.
  await setLanguage(page, 'en');
  await expect(page.getByTestId('home-title')).toHaveText('Understand the market before every decision');
  await expect(page.getByTestId('movers-tab-gainers')).toHaveText('Gainers');
  await expect(page.getByTestId('movers-tab-losers')).toHaveText('Losers');
  await expect(page.getByTestId('home-open-chart')).toHaveText('Open Supercharts');

  // A logged-in user sees the same sections; on a phone (390×844) the page is one column without horizontal scroll.
  await loginViaUi(page);
  await page.goto('/');
  await expect(page.getByTestId('summary-card-BTCUSDT')).toBeVisible();
  await expect(rows).toHaveCount(6);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('summary-card-SOLUSDT')).toBeVisible();
  await expectNoSiteOverflow(page, '/');
});
