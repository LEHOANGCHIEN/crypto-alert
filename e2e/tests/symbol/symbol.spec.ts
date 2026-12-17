import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { resetApp } from '../../helpers/reset';
import { setLanguage } from '../../helpers/lang';
import { api, parseVi, vi, waitLive } from '../../helpers/markets';
import { oracleTechnicals, type Kline } from '../../helpers/technicals';
import { left, pinOpenCandle, pushTick } from '../../helpers/market';
import { pushLiquidation } from '../../helpers/markets';

test.beforeEach(async ({ request }) => resetApp(request));

/** Opens a symbol page (optionally a tab) and waits until the ticker subscription is acknowledged (`data-live`). */
async function openSymbol(page: Page, symbol = 'BTCUSDT', tab = '') {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/symbols/${symbol}${tab}`);
  await waitLive(page, 'coin-page');
}

type CapPoint = { t: number; marketCapUsd: number };
const capHistory = (request: APIRequestContext, symbol: string, range: string) => api<CapPoint[]>(request, `/symbols/${symbol}/market-cap-history?range=${range}`);

test('AC-SYM-01 price and market cap chart switch', async ({ page, request }) => {
  await pinOpenCandle(request, 'BTCUSDT');
  await openSymbol(page);

  // Top-20 coin: the pill switch exists, Price is selected.
  await expect(page.getByTestId('coin-mode-price')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('coin-mode-cap')).toHaveAttribute('aria-selected', 'false');
  await expect(page.getByTestId('coin-chart')).toBeVisible();
  await expect(page.getByTestId('coin-cap-chart')).toHaveCount(0);

  // Market cap: 1M … 1Y enabled, the others disabled with a translated tooltip; the line equals the API (USD compact).
  const requested = page.waitForRequest((r) => r.url().includes('/symbols/BTCUSDT/market-cap-history?range=1M'));
  await page.getByTestId('coin-mode-cap').click();
  await requested;
  await expect(page.getByTestId('coin-mode-cap')).toHaveAttribute('aria-selected', 'true');
  const cap = page.getByTestId('coin-cap-chart');
  await expect(cap).toHaveAttribute('data-mode', 'cap');
  for (const r of ['1M', '3M', '6M', 'YTD', '1Y']) await expect(page.getByTestId(`coin-range-${r}`)).toBeEnabled();
  for (const r of ['24h', '1W', '5Y', '10Y', 'All']) {
    await expect(page.getByTestId(`coin-range-${r}`)).toBeDisabled();
    await expect(page.getByTestId(`coin-range-${r}`)).toHaveAttribute('title', 'Lịch sử vốn hóa chỉ có tối đa 1 năm');
  }
  for (const range of ['1M', '3M', '6M', 'YTD', '1Y', '1M']) {
    const req = range === '1M' ? null : page.waitForRequest((r) => r.url().includes(`/symbols/BTCUSDT/market-cap-history?range=${range}`));
    if (range !== '1M' || (await page.getByTestId('coin-range-1M').getAttribute('aria-pressed')) !== 'true') await page.getByTestId(`coin-range-${range}`).click();
    await req;
    const expected = await capHistory(request, 'BTCUSDT', range);
    expect(expected.length).toBeGreaterThan(1);
    await expect(page.getByTestId(`coin-range-${range}`)).toHaveAttribute('aria-pressed', 'true');
    await expect(cap).toHaveAttribute('data-range', range);
    await expect(cap).toHaveAttribute('data-candle-count', String(expected.length));
    await expect(cap).toHaveAttribute('data-first-close', String(expected[0].marketCapUsd));
    await expect(cap).toHaveAttribute('data-last-close', String(expected[expected.length - 1].marketCapUsd));
  }

  // Tooltip: time and compact USD value of the hovered point.
  const box = (await cap.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
  const tip = page.getByTestId('coin-cap-tooltip');
  await expect(tip).toBeVisible();
  await expect(tip).toContainText(vi.usd(Number(await tip.getAttribute('data-price'))));

  // Back to Price: the price chart returns.
  await page.getByTestId('coin-mode-price').click();
  await expect(page.getByTestId('coin-chart')).toBeVisible();
  await expect(page.getByTestId('coin-cap-chart')).toHaveCount(0);

  // A range without market cap data is replaced by 1M when switching to Market cap.
  await page.getByTestId('coin-range-5Y').click();
  await page.getByTestId('coin-mode-cap').click();
  await expect(page.getByTestId('coin-range-1M')).toHaveAttribute('aria-pressed', 'true');

  // Other pairs (no market cap history in the top-20 job): the switch is not rendered.
  await page.goto('/symbols/SOLUSDT');
  await waitLive(page, 'coin-page');
  await expect(page.getByTestId('coin-chart')).toBeVisible();
  await expect(page.getByTestId('coin-mode-cap')).toHaveCount(0);
  await expect(page.getByTestId('coin-mode-price')).toHaveCount(0);
  expect(await capHistory(request, 'SOLUSDT', '1M')).toEqual([]);
});

const RATING_VI: Record<string, string> = { STRONG_SELL: 'Bán mạnh', SELL: 'Bán', NEUTRAL: 'Trung lập', BUY: 'Mua', STRONG_BUY: 'Mua mạnh' };
const ACTION_VI: Record<number, string> = { 1: 'Mua', 0: 'Trung lập', [-1]: 'Bán' };
const INTERVAL_PILLS: [string, string][] = [['1h', '1h'], ['4h', '4h'], ['1d', '1D'], ['1w', '1W']];
const counts = (c: { buy: number; neutral: number; sell: number }) => `Bán ${c.sell} · Trung lập ${c.neutral} · Mua ${c.buy}`;
const klinesOf = (request: APIRequestContext, symbol: string, interval: string) => api<Kline[]>(request, `/market/klines?symbol=${symbol}&interval=${interval}&limit=1000`);
const isTechnicals = (url: string, symbol: string, interval?: string) => {
  const u = new URL(url);
  return u.pathname === `/api/v1/symbols/${symbol}/technicals` && (interval === undefined || u.searchParams.get('interval') === interval);
};

test('AC-SYM-02 technicals summary gauges', async ({ page, request }) => {
  const techRequests: string[] = [];
  page.on('request', (r) => isTechnicals(r.url(), 'BTCUSDT') && techRequests.push(new URL(r.url()).searchParams.get('interval')!));
  await openSymbol(page);
  const summary = page.getByTestId('tech-summary');
  await expect(summary).toBeVisible();
  for (const [id, label] of INTERVAL_PILLS) await expect(page.getByTestId(`tech-interval-${id}`)).toHaveText(label);
  await expect(page.getByTestId('tech-interval-1d')).toHaveAttribute('aria-selected', 'true'); // default 1D
  await expect(summary).toHaveAttribute('data-interval', '1d');
  await expect(page.getByTestId('tech-gauges')).toHaveAttribute('data-loaded-interval', '1d');
  await expect(page.getByText('Dao động', { exact: true })).toBeVisible();
  await expect(page.getByText('Tổng hợp', { exact: true })).toBeVisible();
  await expect(page.getByText('Đường trung bình', { exact: true })).toBeVisible();

  const check = async (interval: string) => {
    const o = oracleTechnicals(await klinesOf(request, 'BTCUSDT', interval));
    await expect(page.getByTestId('tech-gauges')).toHaveAttribute('data-loaded-interval', interval);
    const groups = [
      ['oscillators', o.oscScore, o.oscRating, o.counts.oscillators],
      ['summary', o.overall, o.rating, o.counts.summary],
      ['movingAverages', o.maScore, o.maRating, o.counts.movingAverages],
    ] as const;
    for (const [id, score, rating, c] of groups) {
      await expect(page.getByTestId(`tech-gauge-${id}-label`), `${interval} ${id}`).toHaveText(RATING_VI[rating]);
      await expect(page.getByTestId(`tech-gauge-${id}-counts`), `${interval} ${id}`).toHaveText(counts(c));
      // Needle angle maps the group score −1…1 to 0…180° (±2°), read from the rendered rotation.
      const rotation = await page.getByTestId(`tech-gauge-${id}-svg-needle`).evaluate((el) => {
        const m = new DOMMatrix(getComputedStyle(el).transform);
        return (Math.atan2(m.b, m.a) * 180) / Math.PI + 90;
      });
      expect(Math.abs(rotation - ((score + 1) / 2) * 180), `${interval} ${id} needle`).toBeLessThanOrEqual(2);
    }
  };
  await check('1d');
  // One GET per pill.
  for (const [id] of INTERVAL_PILLS.filter(([i]) => i !== '1d')) {
    const req = page.waitForRequest((r) => isTechnicals(r.url(), 'BTCUSDT', id));
    await page.getByTestId(`tech-interval-${id}`).click();
    await req;
    await expect(page.getByTestId(`tech-interval-${id}`)).toHaveAttribute('aria-selected', 'true');
    await expect(summary).toHaveAttribute('data-interval', id);
    await check(id);
  }
  expect([...techRequests].sort()).toEqual(['1d', '1h', '1w', '4h']);

  // "Detailed indicators" opens the technicals tab.
  await expect(page.getByTestId('tech-details-link')).toHaveAttribute('href', '/symbols/BTCUSDT/technicals');
  await page.getByTestId('tech-details-link').click();
  await expect(page).toHaveURL(/\/symbols\/BTCUSDT\/technicals$/);
});

test('AC-SYM-03 technicals tab tables vs an independent computation', async ({ page, request }) => {
  const OSC = ['RSI-14', 'MACD-12, 26, 9', 'Momentum-10', 'Stochastic %K-14, 3, 3', 'CCI-20', 'Williams %R-14', 'Awesome Oscillator-5, 34'];
  for (const symbol of ['BTCUSDT', 'ETHUSDT']) {
    await openSymbol(page, symbol, '/technicals');
    await expect(page.getByTestId('tech-tab')).toBeVisible();
    await expect(page.getByTestId('tech-interval-1d')).toHaveAttribute('aria-selected', 'true');
    for (const interval of ['1d', '1h']) {
      if (interval !== '1d') {
        const req = page.waitForRequest((r) => isTechnicals(r.url(), symbol, interval));
        await page.getByTestId(`tech-interval-${interval}`).click();
        await req;
      }
      await expect(page.getByTestId('tech-tables')).toHaveAttribute('data-loaded-interval', interval);
      const o = oracleTechnicals(await klinesOf(request, symbol, interval));
      expect(o.osc.map((i) => `${i.name}-${i.params}`)).toEqual(OSC);
      expect(o.ma).toHaveLength(12);
      const tables = [['osc', o.osc, o.counts.oscillators], ['ma', o.ma, o.counts.movingAverages]] as const;
      for (const [id, items, c] of tables) {
        await expect(page.locator(`[data-testid^="tech-row-${id}-"]`), `${symbol} ${interval} ${id} rows`).toHaveCount(items.length);
        await expect(page.getByTestId(`tech-table-${id}-counts`), `${symbol} ${interval} ${id}`).toHaveText(counts(c));
        for (const item of items) {
          const key = `${id}-${item.name}-${item.params}`;
          const label = `${symbol} ${interval} ${key}`;
          await expect(page.getByTestId(`tech-params-${key}`), label).toHaveText(item.params);
          const shown = parseVi((await page.getByTestId(`tech-value-${key}`).innerText()).trim());
          expect(Math.abs(shown - item.value), `${label} value ${shown} vs ${item.value}`).toBeLessThanOrEqual(0.01);
          const action = page.getByTestId(`tech-action-${key}`);
          await expect(action, label).toHaveText(ACTION_VI[item.signal]);
          const cls = (await action.getAttribute('class')) ?? '';
          expect(cls, label).toMatch(item.signal === 1 ? /text-accent/ : item.signal === -1 ? /text-down/ : /text-text-muted/);
        }
      }
      expect(o.counts.summary.buy + o.counts.summary.neutral + o.counts.summary.sell).toBe(19);
    }
  }
});

type Series = { t: number; value: number }[];
type Liq = { t: number; longUsd: number; shortUsd: number }[];
type Deriv = { hasPerp: boolean; openInterestUsd: number | null; oiChange30dPct: number | null; fundingRate: number | null; nextFundingTime: number | null; oiHistory: Series; fundingHistory: Series; longShortHistory: Series; liquidations24hHourly: Liq; liquidations7dDaily: Liq };
const derivOf = (request: APIRequestContext, symbol: string) => api<Deriv>(request, `/symbols/${symbol}/derivatives`);
const seconds = (hms: string) => hms.split(':').reduce((a, v) => a * 60 + Number(v), 0);
const json = async (loc: ReturnType<Page['getByTestId']>, attr: string) => JSON.parse((await loc.getAttribute(attr)) as string) as number[];

test('AC-SYM-04 derivatives cards on the overview', async ({ page, request }) => {
  const d = await derivOf(request, 'BTCUSDT');
  expect(d.hasPerp).toBe(true);
  await page.clock.install({ time: Date.now() }); // the funding countdown and the 60 s refetch run on the page clock
  await openSymbol(page);

  // Open interest card: USD value, 30-day change, 30-day line, current funding and a countdown that ticks every second.
  await expect(page.getByTestId('deriv-oi-card')).toBeVisible();
  await expect(page.getByTestId('deriv-oi')).toHaveText(vi.usd(d.openInterestUsd!));
  await expect(page.getByTestId('deriv-oi-change')).toHaveText(vi.percent(d.oiChange30dPct!));
  await expect(page.getByTestId('deriv-oi-line')).toHaveAttribute('data-points', String(d.oiHistory.length));
  expect(await json(page.getByTestId('deriv-oi-line'), 'data-values')).toEqual(d.oiHistory.map((p) => p.value));
  await expect(page.getByTestId('deriv-funding')).toHaveText(vi.funding(d.fundingRate!));
  const countdown = page.getByTestId('deriv-countdown');
  await expect(countdown).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
  // The deadline the page shows must be the one the API reports now (a settlement passing in between would make them differ).
  const shownNext = Number(await countdown.getAttribute('data-next'));
  expect(shownNext).toBe((await derivOf(request, 'BTCUSDT')).nextFundingTime);
  const remaining = async () => shownNext - (await page.evaluate(() => Date.now()));
  const first = seconds((await countdown.innerText()).trim());
  expect(Math.abs(first - (await remaining()) / 1000)).toBeLessThanOrEqual(2);
  await page.clock.fastForward(5000);
  await expect.poll(async () => seconds((await countdown.innerText()).trim())).toBeLessThanOrEqual(first - 4);
  await expect.poll(async () => Math.abs(seconds((await countdown.innerText()).trim()) - (await remaining()) / 1000)).toBeLessThanOrEqual(2);
  await page.clock.runFor(1000);
  await expect.poll(async () => seconds((await countdown.innerText()).trim())).toBeLessThanOrEqual(first - 5);

  // Liquidations card: sampled total + 24 hourly long/short bars; a mock liquidation appears after the next refetch.
  await expect(page.getByTestId('deriv-liq-sampled')).toHaveText('(mẫu)');
  await expect(page.getByTestId('deriv-liq-total')).toHaveAttribute('data-value', '0');
  await expect(page.getByTestId('deriv-liq-bars')).toHaveAttribute('data-points', '24');
  await pushLiquidation(request, 'BTCUSDT', 'SELL', 1_000_000);
  await pushLiquidation(request, 'BTCUSDT', 'BUY', 250_000);
  await page.clock.fastForward(61_000); // the overview refetches every 60 s
  await expect(page.getByTestId('deriv-liq-total')).toHaveAttribute('data-value', '1250000');
  await expect(page.getByTestId('deriv-liq-total')).toHaveText(vi.usd(1_250_000));
  await expect(page.getByTestId('deriv-liq-long')).toContainText(vi.usd(1_000_000));
  await expect(page.getByTestId('deriv-liq-short')).toContainText(vi.usd(250_000));
  const after = await derivOf(request, 'BTCUSDT');
  expect(await json(page.getByTestId('deriv-liq-bars'), 'data-long')).toEqual(after.liquidations24hHourly.map((p) => p.longUsd));
  expect(await json(page.getByTestId('deriv-liq-bars'), 'data-short')).toEqual(after.liquidations24hHourly.map((p) => p.shortUsd));

  // A pair without a perpetual: one translated message instead of both cards.
  await page.goto('/symbols/LINKUSDT');
  await expect(page.getByTestId('deriv-no-futures')).toHaveText('Cặp này không có thị trường futures');
  await expect(page.getByTestId('deriv-oi-card')).toHaveCount(0);
  await expect(page.getByTestId('deriv-liq-card')).toHaveCount(0);

  // A failing source: this section says "temporarily unavailable", the rest of the page keeps working.
  await request.post('/api/v1/test/sources/state', { data: { source: 'derivatives', failing: true, clearCache: true } });
  await page.goto('/symbols/BTCUSDT');
  await expect(page.getByTestId('source-unavailable').first()).toBeVisible();
  await expect(page.getByTestId('coin-name')).toHaveText('Bitcoin');
  await expect(page.getByTestId('deriv-cards')).toHaveCount(0);
});

test('AC-SYM-05 derivatives tab charts', async ({ page, request }) => {
  const d = await derivOf(request, 'BTCUSDT');
  await openSymbol(page, 'BTCUSDT', '/derivatives');
  await expect(page.getByTestId('deriv-tab')).toBeVisible();
  for (const [id, title] of [['oi', 'Open interest — 30 ngày'], ['funding', 'Funding rate — 30 ngày (trung bình ngày)'], ['ratio', 'Tỷ lệ tài khoản Long/Short — 30 ngày'], ['liq', 'Thanh lý — 7 ngày']]) {
    await expect(page.getByTestId(`deriv-chart-${id}`)).toContainText(title);
    await expect(page.getByTestId(`deriv-chart-${id}`)).toContainText('Nguồn: Binance Futures');
  }
  // Values equal GET /symbols/:symbol/derivatives.
  expect(d.oiHistory).toHaveLength(30);
  expect(await json(page.getByTestId('deriv-oi-chart'), 'data-values')).toEqual(d.oiHistory.map((p) => p.value));
  expect(await json(page.getByTestId('deriv-funding-chart'), 'data-values')).toEqual(d.fundingHistory.map((p) => p.value));
  expect(await json(page.getByTestId('deriv-ratio-chart'), 'data-values')).toEqual(d.longShortHistory.map((p) => p.value));
  await expect(page.getByTestId('deriv-chart-oi-last')).toHaveText(vi.usd(d.oiHistory[29].value));
  await expect(page.getByTestId('deriv-chart-funding-last')).toHaveText(vi.funding(d.fundingHistory[29].value));
  await expect(page.getByTestId('deriv-chart-ratio-last')).toHaveText(vi.decimal(d.longShortHistory[29].value, 2));
  // Funding bars are colored by sign.
  for (const [i, p] of d.fundingHistory.entries()) {
    await expect(page.getByTestId(`deriv-funding-chart-bar-${i}`)).toHaveAttribute('data-sign', p.value > 0 ? 'positive' : p.value < 0 ? 'negative' : 'zero');
  }
  expect(d.fundingHistory.some((p) => p.value > 0) && d.fundingHistory.some((p) => p.value < 0)).toBe(true);
  // ETHUSDT has a 4h funding cadence in the mock (6 settlements per UTC day): its daily average is the mean of the six values computed here from the fixture rule
  // (rate of settlement k of the day d days ago = 0.0001·sin((d+base)/4) + 0.00002·(k−1), base = hash(symbol) % 90 + 10), not read back from the API.
  const hours = (JSON.parse(readFileSync(join(__dirname, '../../../backend/src/modules/derivatives/providers/mock/fixtures/derivatives-history.json'), 'utf8')) as { fundingIntervalHours: Record<string, number> }).fundingIntervalHours.ETHUSDT;
  expect(hours).toBe(4);
  const eth = await derivOf(request, 'ETHUSDT');
  expect(eth.fundingHistory).toHaveLength(30);
  const base = ([...'ETHUSDT'].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7) % 90) + 10;
  for (const [i, p] of eth.fundingHistory.entries()) {
    const wave = Math.sin((29 - i + base) / 4);
    const rates = Array.from({ length: 24 / hours }, (_, k) => Number((0.0001 * wave + 0.00002 * (k - 1)).toFixed(8)));
    expect(p.value).toBeCloseTo(rates.reduce((a, b) => a + b, 0) / rates.length, 9);
  }
  // Liquidations — 7 days: daily long/short bars.
  await expect(page.getByTestId('deriv-liq-chart')).toHaveAttribute('data-points', '7');
  expect(await json(page.getByTestId('deriv-liq-chart'), 'data-long')).toEqual(d.liquidations7dDaily.map((p) => p.longUsd));
  expect(await json(page.getByTestId('deriv-liq-chart'), 'data-short')).toEqual(d.liquidations7dDaily.map((p) => p.shortUsd));

  // A pair without a perpetual shows the same translated message.
  await page.goto('/symbols/LINKUSDT/derivatives');
  await expect(page.getByTestId('deriv-no-futures')).toHaveText('Cặp này không có thị trường futures');
  await expect(page.getByTestId('deriv-tab')).toHaveCount(0);
});

type Seasonals = { years: { year: number; months: (number | null)[]; partialMonth: number | null }[]; average: (number | null)[]; positiveShare: (number | null)[] };
const BUCKET = (pct: number) => (pct <= -5 ? 'down-3' : pct <= -2 ? 'down-2' : pct <= -0.1 ? 'down-1' : pct < 0.1 ? 'neutral' : pct < 2 ? 'up-1' : pct < 5 ? 'up-2' : 'up-3');
const rgb = (s: string) => (s.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
const luminance = ([r, g, b]: number[]) => {
  const f = (c: number) => ((c / 255) <= 0.03928 ? c / 255 / 12.92 : (((c / 255) + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

async function checkSeasonalsTable(page: Page, request: APIRequestContext, extended: boolean) {
  const s = await api<Seasonals>(request, '/symbols/BTCUSDT/seasonals');
  expect(s.years.length).toBeGreaterThanOrEqual(2);
  expect(s.years.length).toBeLessThanOrEqual(5);
  const now = new Date();
  await expect(page.locator('[data-testid^="seas-row-"]')).toHaveCount(s.years.length);
  const rows = await page.locator('[data-testid^="seas-row-"]').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-testid')!.replace('seas-row-', ''))));
  expect(rows).toEqual(s.years.map((y) => y.year)); // newest year first
  expect(rows[0]).toBe(now.getUTCFullYear());
  for (const y of s.years) {
    for (let m = 0; m < 12; m++) {
      const cell = page.getByTestId(`seas-cell-${y.year}-${m + 1}`);
      const v = y.months[m];
      await expect(cell).toHaveAttribute('data-value', v === null ? '' : String(v));
      await expect(cell).toHaveText(v === null ? '—' : `${vi.percent(v)}${y.partialMonth === m ? '*' : ''}`);
      await expect(cell).toHaveAttribute('data-partial', String(y.partialMonth === m));
      if (v !== null) {
        await expect(cell).toHaveAttribute('data-bucket', BUCKET(v));
        // Background = the heat token of the bucket; text keeps ≥ 4.5:1 contrast on it.
        const colors = await cell.evaluate((el, bucket) => {
          const probe = document.createElement('span');
          probe.style.color = `var(--color-heat-${bucket})`;
          document.body.append(probe);
          const token = getComputedStyle(probe).color;
          probe.remove();
          return { bg: getComputedStyle(el).backgroundColor, fg: getComputedStyle(el).color, token };
        }, BUCKET(v));
        expect(colors.bg).toBe(colors.token);
        expect(contrast(rgb(colors.fg), rgb(colors.bg)), `${y.year}-${m + 1}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  }
  // The current month is marked partial; later months of the current year are "—".
  const cur = s.years[0];
  expect(cur.partialMonth).toBe(now.getUTCMonth());
  for (let m = now.getUTCMonth() + 1; m < 12; m++) await expect(page.getByTestId(`seas-cell-${cur.year}-${m + 1}`)).toHaveText('—');
  if (extended) {
    for (let m = 0; m < 12; m++) {
      await expect(page.getByTestId(`seas-avg-${m + 1}`)).toHaveText(s.average[m] === null ? '—' : vi.percent(s.average[m]!));
      await expect(page.getByTestId(`seas-pos-${m + 1}`)).toHaveText(s.positiveShare[m] === null ? '—' : `${vi.decimal(s.positiveShare[m]!, 0)}%`);
    }
    await expect(page.getByTestId('seasonals')).toContainText('Trung bình');
    await expect(page.getByTestId('seasonals')).toContainText('Tháng dương %');
  } else {
    await expect(page.getByTestId('seas-average')).toHaveCount(0);
    await expect(page.getByTestId('seas-positive')).toHaveCount(0);
  }
  return s;
}

test('AC-SYM-06 seasonals table', async ({ page, request }) => {
  await openSymbol(page);
  const s = await checkSeasonalsTable(page, request, false); // overview section
  await page.getByTestId('seasonals').getByRole('link', { name: /Mùa vụ/ }).click();
  await expect(page).toHaveURL(/\/symbols\/BTCUSDT\/seasonals$/);
  await checkSeasonalsTable(page, request, true); // tab: + Average and Positive months %

  // At least 3 months recomputed independently from the 1d klines (last close of the month / last close of the previous month − 1).
  const k = await api<{ openTime: number; close: number }[]>(request, '/market/klines?symbol=BTCUSDT&interval=1d&limit=1000');
  const lastClose = new Map<number, number>();
  for (const c of k) lastClose.set(new Date(c.openTime).getUTCFullYear() * 12 + new Date(c.openTime).getUTCMonth(), c.close);
  const now = new Date();
  const curKey = now.getUTCFullYear() * 12 + now.getUTCMonth();
  let checked = 0;
  for (let key = curKey - 1; key > curKey - 14 && checked < 4; key--) {
    const prev = lastClose.get(key - 1);
    const close = lastClose.get(key);
    if (prev === undefined || close === undefined) continue;
    const expected = (close / prev - 1) * 100;
    const cell = page.getByTestId(`seas-cell-${Math.floor(key / 12)}-${(key % 12) + 1}`);
    expect(Math.abs(Number(await cell.getAttribute('data-value')) - expected)).toBeLessThanOrEqual(1e-4);
    await expect(cell).toHaveText(vi.percent(expected));
    checked++;
  }
  expect(checked).toBeGreaterThanOrEqual(3);
  expect(s.years[0].year).toBe(now.getUTCFullYear());
});

test('AC-SYM-07 pairs tab', async ({ page, request }) => {
  await openSymbol(page, 'BTCUSDT', '/pairs');
  type Pair = { symbol: string; quoteAsset: string; lastPrice: number; change24hPct: number; quoteVolume: number; quoteVolumeUsdt: number | null };
  const btc = await api<Pair[]>(request, '/symbols/BTCUSDT/pairs');
  expect(btc.map((p) => p.symbol)).toEqual(['BTCUSDT', 'BTCUSDC']);
  await expect(page.locator('[data-testid^="pairs-row-"]')).toHaveCount(2);
  for (const p of btc) {
    await expect(page.getByTestId(`pairs-price-${p.symbol}`)).toHaveText(p.quoteAsset === 'USDT' ? vi.price(p.lastPrice, 2) : vi.autoPrice(p.lastPrice));
    await expect(page.getByTestId(`pairs-change-${p.symbol}`)).toHaveText(vi.percent(p.change24hPct));
    await expect(page.getByTestId(`pairs-vol-${p.symbol}`)).toHaveText(`${vi.compact(p.quoteVolume)} ${p.quoteAsset}`);
    await expect(page.getByTestId(`pairs-volusdt-${p.symbol}`)).toHaveText(p.quoteVolumeUsdt === null ? '—' : vi.usd(p.quoteVolumeUsdt));
  }
  // USDT pairs link to their page, other pairs are not links.
  await expect(page.getByTestId('pairs-link-BTCUSDT')).toHaveAttribute('href', '/symbols/BTCUSDT');
  await expect(page.getByTestId('pairs-link-BTCUSDC')).toHaveCount(0);
  await expect(page.getByTestId('pairs-name-BTCUSDC')).toHaveText('BTCUSDC');
  await expect(page.getByTestId('pairs-volusdt-BTCUSDC')).toHaveText('—'); // no USDCUSDT pair: never assumed 1:1

  // A mock tick on the USDT pair updates its row within 2 s.
  const deadline = Date.now() + 2000;
  const t = await pushTick(request, 'BTCUSDT', btc[0].lastPrice + 77);
  await expect(page.getByTestId('pairs-price-BTCUSDT')).toHaveText(vi.price(btc[0].lastPrice + 77, 2), { timeout: left(deadline) });
  await expect(page.getByTestId('pairs-change-BTCUSDT')).toHaveText(vi.percent(t.priceChangePercent), { timeout: left(deadline) });

  // ETHUSDT lists ETHUSDT and ETHBTC (converted through BTCUSDT).
  await page.goto('/symbols/ETHUSDT/pairs');
  await waitLive(page, 'coin-page');
  const eth = await api<Pair[]>(request, '/symbols/ETHUSDT/pairs');
  expect(eth.map((p) => p.symbol).sort()).toEqual(['ETHBTC', 'ETHUSDT']);
  await expect(page.locator('[data-testid^="pairs-row-"]')).toHaveCount(2);
  const ethbtc = eth.find((p) => p.symbol === 'ETHBTC')!;
  await expect(page.getByTestId('pairs-volusdt-ETHBTC')).toHaveText(vi.usd(ethbtc.quoteVolumeUsdt!));
  await expect(page.getByTestId('pairs-link-ETHUSDT')).toHaveAttribute('href', '/symbols/ETHUSDT');
  await expect(page.getByTestId('pairs-link-ETHBTC')).toHaveCount(0);
});

test('AC-SYM-08 sidebar and FAQ', async ({ page, request }) => {
  await pinOpenCandle(request, 'BTCUSDT');
  await openSymbol(page);
  const ov = await api<{ volumeTodayQuote: number; volumeAvg30dQuote: number; name: string; lastPrice: number; priceChangePercent: number; maxSupply: number; athUsd: number; athChangePct: number; marketCapUsd: number }>(request, '/symbols/BTCUSDT/overview');
  const profile = await api<{ description: string; descriptionVi: string }>(request, '/symbols/BTCUSDT/profile');

  // Layout: sidebar right of the main column on desktop; below it under 1024 px.
  const main = (await page.getByTestId('coin-header').boundingBox())!;
  const side = (await page.getByTestId('symbol-sidebar').boundingBox())!;
  expect(side.x).toBeGreaterThanOrEqual(main.x + main.width);

  // Guest: translated login prompt with return-to.
  await expect(page.getByTestId('sidebar-watchlist-guest')).toHaveText('Đăng nhập để xem danh sách theo dõi tại đây.');
  await expect(page.locator('[data-testid^="sidebar-watchlist-row-"]')).toHaveCount(0);
  await page.getByTestId('sidebar-watchlist-login').click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('page-login')).toBeVisible();
  await page.getByTestId('field-email').fill('demo@example.com');
  await page.getByTestId('field-password').fill('Demo@123456');
  await page.getByTestId('submit-login').click();
  await expect(page).toHaveURL(/\/symbols\/BTCUSDT$/); // back where the visitor came from
  await waitLive(page, 'coin-page');

  // Logged in: own items with live price and 24h %; each links to its symbol page; a tick updates the row within 2 s.
  const tickers = await api<{ symbol: string; lastPrice: number; priceChangePercent: number }[]>(request, '/market/tickers');
  for (const s of ['BTCUSDT', 'ETHUSDT', 'SOLUSDT']) {
    const tk = tickers.find((x) => x.symbol === s)!;
    await expect(page.getByTestId(`sidebar-watchlist-row-${s}`)).toHaveAttribute('href', `/symbols/${s}`);
    await expect(page.getByTestId(`sidebar-watchlist-price-${s}`)).toHaveText(vi.price(tk.lastPrice, 2));
    await expect(page.getByTestId(`sidebar-watchlist-change-${s}`)).toHaveText(vi.percent(tk.priceChangePercent));
  }
  const deadline = Date.now() + 2000;
  await pushTick(request, 'ETHUSDT', 3999.99);
  await expect(page.getByTestId('sidebar-watchlist-price-ETHUSDT')).toHaveText(vi.price(3999.99, 2), { timeout: left(deadline) });
  await expect(page.getByTestId('sidebar-watchlist-add')).toBeDisabled(); // BTCUSDT is already listed
  await page.getByTestId('sidebar-watchlist-row-ETHUSDT').click();
  await expect(page).toHaveURL(/\/symbols\/ETHUSDT$/);

  // "+" adds the current pair (F6 rules).
  await page.goto('/symbols/XRPUSDT');
  await waitLive(page, 'coin-page');
  await expect(page.getByTestId('sidebar-watchlist-row-XRPUSDT')).toHaveCount(0);
  const added = page.waitForResponse((r) => r.url().includes('/api/v1/watchlist/XRPUSDT') && r.request().method() === 'PUT');
  await page.getByTestId('sidebar-watchlist-add').click();
  expect((await added).ok()).toBe(true);
  await expect(page.getByTestId('sidebar-watchlist-row-XRPUSDT')).toBeVisible();
  await expect(page.getByTestId('sidebar-watchlist-add')).toBeDisabled();

  // Volume today vs the 30-day average: both numbers and the ratio, recomputed from the 1d klines.
  await page.goto('/symbols/BTCUSDT');
  await waitLive(page, 'coin-page');
  const k = await api<{ isClosed: boolean; quoteVolume: number }[]>(request, '/market/klines?symbol=BTCUSDT&interval=1d&limit=1000');
  const avg = k.filter((c) => c.isClosed).slice(-30).reduce((a, c) => a + c.quoteVolume, 0) / 30;
  const today = k[k.length - 1].quoteVolume;
  expect(Math.abs(ov.volumeAvg30dQuote - avg)).toBeLessThan(1e-3 * avg);
  await expect(page.getByTestId('sidebar-volume-today')).toHaveText(vi.usd(today));
  await expect(page.getByTestId('sidebar-volume-avg')).toHaveText(vi.usd(avg));
  await expect(page.getByTestId('sidebar-volume-ratio')).toHaveText(`${vi.decimal(today / avg, 2)}×`);
  expect(Math.abs(Number(await page.getByTestId('sidebar-volume-bar').getAttribute('data-ratio')) - today / avg)).toBeLessThan(1e-6);

  // FAQ: accordion buttons with aria-expanded; templated answers use the page's numbers; no "where to buy".
  const ids = ['what', 'price', 'supply', 'ath', 'cap'];
  await expect(page.locator('[data-testid^="faq-q-"]')).toHaveCount(ids.length);
  await expect(page.getByTestId('faq')).not.toContainText('Mua Bitcoin ở đâu');
  // Vietnamese UI: the Vietnamese description (BTC has one), no "original" label
  const sentences = profile.descriptionVi.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/).slice(0, 2).join(' ');
  const answers: Record<string, [string, string]> = {
    what: ['Bitcoin là gì?', sentences],
    price: ['Giá Bitcoin hôm nay là bao nhiêu?', `Giá Bitcoin hôm nay là ${vi.price(ov.lastPrice, 2)} USDT (${vi.percent(ov.priceChangePercent)} trong 24 giờ).`],
    supply: ['Nguồn cung tối đa của Bitcoin là bao nhiêu?', `Nguồn cung tối đa của Bitcoin là ${vi.compact(ov.maxSupply)} BTC.`],
    ath: ['Đỉnh lịch sử của Bitcoin là bao nhiêu?', `Đỉnh lịch sử của Bitcoin là ${vi.autoPrice(ov.athUsd)} USD (hiện ${vi.percent(ov.athChangePct)} so với đỉnh).`],
    cap: ['Vốn hóa hiện tại của Bitcoin?', `Vốn hóa hiện tại của Bitcoin là ${vi.usd(ov.marketCapUsd)}.`],
  };
  for (const id of ids) {
    const q = page.getByTestId(`faq-q-${id}`);
    await expect(q).toContainText(answers[id][0]);
    await expect(q).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId(`faq-a-${id}`)).toBeHidden();
    await q.click();
    await expect(q).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId(`faq-a-${id}`)).toBeVisible();
    await expect(page.getByTestId(`faq-a-${id}`)).toHaveText(answers[id][1]);
  }
  await page.getByTestId('faq-q-cap').click();
  await expect(page.getByTestId('faq-q-cap')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('faq-description-lang')).toHaveCount(0);

  // O1: ETH has no Vietnamese text → the English first two sentences plus the translated "original" label (shown with the answer).
  const ethProfile = await api<{ description: string }>(request, '/symbols/ETHUSDT/profile');
  const ethSentences = ethProfile.description.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/).slice(0, 2).join(' ');
  await openSymbol(page, 'ETHUSDT');
  await expect(page.getByTestId('faq-description-lang')).toBeHidden();
  await page.getByTestId('faq-q-what').click();
  await expect(page.getByTestId('faq-a-what')).toHaveText(ethSentences);
  await expect(page.getByTestId('faq-description-lang')).toHaveText('Mô tả gốc bằng tiếng Anh');
  // English UI: always the English text, never the label (BTC has both languages).
  await openSymbol(page, 'BTCUSDT');
  await setLanguage(page, 'en');
  await expect(page.getByTestId('faq-q-what')).toContainText('What is Bitcoin?');
  await page.getByTestId('faq-q-what').click();
  await expect(page.getByTestId('faq-a-what')).toHaveText(profile.description.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/).slice(0, 2).join(' '));
  await expect(page.getByTestId('faq-description-lang')).toHaveCount(0);
  await setLanguage(page, 'vi');
  await expect(page.getByTestId('faq-q-what')).toContainText('Bitcoin là gì?');

  // Unknown values are omitted (no CoinGecko data): only the price question remains.
  await request.post('/api/v1/test/sources/state', { data: { source: 'catalog', failing: false, clearCache: true } });
  await page.reload();
  await expect(page.locator('[data-testid^="faq-q-"]')).toHaveCount(1);
  await expect(page.getByTestId('faq-q-price')).toBeVisible();

  // Mobile: the sidebar sits below the main column; no horizontal page scroll.
  await page.setViewportSize({ width: 390, height: 844 });
  const m = { faq: (await page.getByTestId('faq').boundingBox())!, side: (await page.getByTestId('symbol-sidebar').boundingBox())! };
  expect(m.side.y).toBeGreaterThanOrEqual(m.faq.y + m.faq.height - 1);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
