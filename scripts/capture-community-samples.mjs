// Captures the snapshots of the community samples (reviews/community-samples.decision.md §2) from REAL Binance data.
// Needs a local `npm run dev` with MARKET_DATA_PROVIDER=binance and the seeded demo user. The app's own "Đăng ý tưởng" flow is
// used; the final `POST /api/v1/ideas` is intercepted and aborted, so nothing is written to the database.
// Usage: node scripts/capture-community-samples.mjs   (BASE_URL defaults to http://localhost:5173)
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '../backend/prisma/community-samples');
const MAX_BYTES = 200 * 1024;

/** One entry per sample idea: file name, pair, interval, extra indicators (MA 7/25/99 and volume are always on). */
export const CAPTURES = [
  { file: '1-btcusdt-4h', symbol: 'BTCUSDT', tf: '4h', rsi: false, macd: false },
  { file: '2-ethusdt-1d', symbol: 'ETHUSDT', tf: '1d', rsi: true, macd: false },
  { file: '3-solusdt-1h', symbol: 'SOLUSDT', tf: '1h', rsi: false, macd: true },
  { file: '4-bnbusdt-4h', symbol: 'BNBUSDT', tf: '4h', rsi: false, macd: false },
  { file: '5-xrpusdt-1d', symbol: 'XRPUSDT', tf: '1d', rsi: true, macd: false },
  { file: '6-dogeusdt-4h', symbol: 'DOGEUSDT', tf: '4h', rsi: false, macd: false },
  { file: '7-btcusdt-1d', symbol: 'BTCUSDT', tf: '1d', rsi: false, macd: false },
  { file: '8-ethusdt-4h', symbol: 'ETHUSDT', tf: '4h', rsi: true, macd: false },
];

async function setIndicators(page, { rsi, macd }) {
  await page.getByTestId('indicators-button').click();
  await page.getByTestId('ind-rsi-toggle').setChecked(rsi);
  await page.getByTestId('ind-macd-toggle').setChecked(macd);
  await page.keyboard.press('Escape');
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ baseURL: BASE, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  await page.goto('/login');
  await page.getByTestId('field-email').fill(process.env.DEMO_EMAIL ?? 'demo@example.com');
  await page.getByTestId('field-password').fill(process.env.DEMO_PASSWORD ?? 'Demo@123456');
  await page.getByTestId('submit-login').click();
  await page.getByTestId('user-menu').waitFor();
  await page.goto('/settings');
  await page.getByTestId('settings-theme-dark').click();

  const charts = {};
  for (const c of CAPTURES) {
    await page.goto(`/chart/${c.symbol}?tf=${c.tf}`);
    await page.getByTestId('chart-root').waitFor();
    await setIndicators(page, c);
    await page.waitForFunction(() => /^\d+,\d+$/.test(document.querySelector('[data-testid="chart-root"]')?.getAttribute('data-visible-range') ?? ''));
    await page.waitForTimeout(1500); // live candles and indicator panes settle before the picture
    await page.getByTestId('chart-publish').click();
    await page.getByTestId('idea-form').waitFor();
    await page.getByTestId('field-title').fill('Mẫu');
    let captured;
    await page.route('**/api/v1/ideas', async (route) => {
      const req = route.request();
      if (req.method() !== 'POST') return route.continue();
      const form = await new Response(req.postDataBuffer(), { headers: { 'content-type': req.headers()['content-type'] } }).formData();
      captured = { image: Buffer.from(await form.get('image').arrayBuffer()), type: form.get('image').type, data: JSON.parse(form.get('data')) };
      await route.abort();
    });
    await page.getByTestId('idea-submit').click();
    for (let i = 0; i < 50 && !captured; i++) await page.waitForTimeout(100);
    await page.unroute('**/api/v1/ideas');
    if (!captured) throw new Error(`${c.file}: no publish request`);
    const isWebp = captured.image.subarray(0, 4).toString() === 'RIFF' && captured.image.subarray(8, 12).toString() === 'WEBP';
    if (!isWebp) throw new Error(`${c.file}: snapshot is ${captured.type}, not WebP`);
    if (captured.image.length > MAX_BYTES) throw new Error(`${c.file}: ${captured.image.length} B > ${MAX_BYTES} B`);
    writeFileSync(join(OUT, `${c.file}.webp`), captured.image);
    charts[c.file] = captured.data.chartState;
    console.log(`${c.file}: ${captured.image.length} B, range ${JSON.stringify(captured.data.chartState.range)}`);
  }
  // Leave the demo user's own indicator settings as they were by default.
  await page.goto('/chart/BTCUSDT');
  await setIndicators(page, { rsi: false, macd: false });
  writeFileSync(join(OUT, 'charts.json'), `${JSON.stringify({ capturedAt: new Date().toISOString(), charts }, null, 2)}\n`);
  await browser.close();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
