import { test, expect } from '@playwright/test';
import { api, waitLive } from '../../helpers/markets';
import { FIXTURES, newsRows, prepareNews, rowIds } from '../../helpers/news';
import { expectNoSiteOverflow } from '../../helpers/overflow';
import { resetApp } from '../../helpers/reset';

type List = { items: { id: number; title: string; coins: { symbol: string }[] }[] };
const MENU = { latest: '/news', bitcoin: '/news?coin=BTCUSDT', ethereum: '/news?coin=ETHUSDT' };

test.beforeEach(async ({ request }) => resetApp(request));

test('AC-NEWS-05 news on the symbol page, home and menus', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  // Without any article the sections are hidden and the tab says so.
  await page.goto('/');
  await expect(page.getByTestId('home-movers')).toBeVisible();
  await expect(page.getByTestId('home-news')).toHaveCount(0);
  await page.goto('/symbols/BTCUSDT/news');
  await expect(page.getByTestId('news-empty')).toHaveText('Chưa có tin nào về coin này.');

  await prepareNews(request);
  const all = (await api<List>(request, '/news?limit=50')).items;
  const bitcoin = all.filter((i) => i.coins.some((c) => c.symbol === 'BTCUSDT')).map((i) => i.id);
  expect(bitcoin.length).toBeGreaterThan(20);
  expect(bitcoin.length).toBeLessThan(all.length);

  // Overview section: the 3 newest articles about Bitcoin and the link to all of them.
  await page.goto('/symbols/BTCUSDT');
  await waitLive(page, 'coin-page');
  const section = page.getByTestId('symbol-news');
  await expect(section.locator('h2')).toContainText('Tin mới nhất');
  expect(await rowIds(section, 3)).toEqual(bitcoin.slice(0, 3));
  await expect(page.getByTestId('symbol-news-all')).toHaveText('Xem tất cả tin');
  await page.getByTestId('symbol-news-all').click();
  await expect(page).toHaveURL(/\/symbols\/BTCUSDT\/news$/);
  await expect(page.getByTestId('symbol-tab-news')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('symbol-tab-news')).toHaveText('Tin tức');

  // The tab: only articles about Bitcoin, 20 at a time.
  const tab = page.getByTestId('news-list');
  expect(await rowIds(tab, 20)).toEqual(bitcoin.slice(0, 20));
  await page.getByTestId('news-load-more').click();
  expect(await rowIds(tab, bitcoin.length)).toEqual(bitcoin);
  await expect(tab.getByTestId('news-coin-BTCUSDT')).toHaveCount(bitcoin.length);
  await expect(page.getByTestId('news-load-more')).toHaveCount(0);

  // Home: the 6 newest of all.
  await page.goto('/');
  const home = page.getByTestId('home-news');
  await expect(home.locator('h2')).toContainText('Tin mới');
  expect(await rowIds(home, 6)).toEqual(all.slice(0, 6).map((i) => i.id));
  await expect(newsRows(home).first().getByTestId('news-headline')).toHaveText(`[vi] ${FIXTURES[0].title}`);
  await expect(page.getByTestId('home-news-all')).toHaveAttribute('href', '/news');

  // Header menu; "Bitcoin news" opens the list with the coin filter set.
  await page.getByTestId('nav-news').click();
  const panel = page.getByTestId('nav-news-panel');
  await expect(panel.locator('a')).toHaveCount(3);
  for (const [id, href] of Object.entries(MENU)) await expect(panel.getByTestId(`nav-news-${id}`)).toHaveAttribute('href', href);
  await page.getByTestId('nav-news-bitcoin').click();
  await expect(page).toHaveURL(/\/news\?coin=BTCUSDT$/);
  await expect(page.getByTestId('chip-coin-button')).toHaveText('Coin: BTC');
  expect(await rowIds(page, 20)).toEqual(bitcoin.slice(0, 20));

  // Phone: the drawer lists the same three; no horizontal scroll on the pages with news.
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ['/symbols/BTCUSDT', '/symbols/BTCUSDT/news', '/']) {
    await page.goto(path);
    await expect(newsRows(page).first()).toBeVisible();
    await expectNoSiteOverflow(page, path);
  }
  await page.getByTestId('nav-menu-button').click();
  const drawer = page.getByTestId('nav-main');
  for (const [id, href] of Object.entries(MENU)) await expect(drawer.getByTestId(`nav-news-${id}`)).toHaveAttribute('href', href);
  await drawer.getByTestId('nav-news-ethereum').click();
  await expect(page).toHaveURL(/\/news\?coin=ETHUSDT$/);
  await expect(page.getByTestId('nav-main')).toHaveCount(0);
});
