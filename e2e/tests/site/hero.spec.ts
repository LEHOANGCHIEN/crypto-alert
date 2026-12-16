import { test, expect, type Page } from '@playwright/test';
import { resetApp } from '../../helpers/reset';
import { setLanguage } from '../../helpers/lang';
import { expectNoSiteOverflow } from '../../helpers/overflow';
import { expectHeroContentOnTop } from '../../helpers/hero';
import { chooseTheme } from '../../helpers/theme';

test.beforeEach(async ({ request }) => resetApp(request));

/** Lines of the headline as rendered: the words (split on normal spaces only, so U+00A0 groups stay together) grouped by their top edge. */
async function headlineLines(page: Page): Promise<string[]> {
  return page.getByTestId('home-title').evaluate((h) => {
    const text = h.firstChild as Text;
    const lines = new Map<number, string[]>();
    let offset = 0;
    for (const word of text.data.split(' ')) {
      const range = document.createRange();
      range.setStart(text, offset);
      range.setEnd(text, offset + word.length);
      const top = Math.round(range.getClientRects()[0].top);
      lines.set(top, [...(lines.get(top) ?? []), word]);
      offset += word.length + 1;
    }
    return [...lines.entries()].sort((a, b) => a[0] - b[0]).map(([, words]) => words.join(' ').replace(/\u00a0/g, ' '));
  });
}

test('AC-SITE-07 full-screen hero with NASA video', async ({ page, request }) => {
  // The media is served by the app with a long immutable cache; a missing file is a 404 (not the SPA page).
  const media = await request.get('/media/hero-earth-poster.webp');
  expect(media.status()).toBe(200);
  expect(media.headers()['cache-control']).toContain('max-age=31536000');
  expect(media.headers()['cache-control']).toContain('immutable');
  expect((await request.get('/media/missing-file.webm')).status()).toBe(404);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const hero = page.getByTestId('home-hero');
  await expect(hero).toBeVisible();

  // Height = viewport − header (±1 px), directly under the header.
  const header = (await page.getByTestId('site-header').boundingBox())!;
  const box = (await hero.boundingBox())!;
  expect(Math.abs(box.height - (900 - header.height))).toBeLessThanOrEqual(1);
  expect(Math.abs(box.y - (header.y + header.height))).toBeLessThanOrEqual(1);

  // Headline + buttons are centered in the hero (within 8 px, both axes).
  const title = (await page.getByTestId('home-title').boundingBox())!;
  const open = (await page.getByTestId('home-open-chart').boundingBox())!;
  const markets = (await page.getByTestId('home-view-markets').boundingBox())!;
  const group = { left: Math.min(title.x, open.x), right: Math.max(title.x + title.width, markets.x + markets.width), top: title.y, bottom: Math.max(open.y + open.height, markets.y + markets.height) };
  expect(Math.abs((group.left + group.right) / 2 - (box.x + box.width / 2))).toBeLessThanOrEqual(8);
  expect(Math.abs((group.top + group.bottom) / 2 - (box.y + box.height / 2))).toBeLessThanOrEqual(8);

  // vi headline = exactly two lines.
  expect(await headlineLines(page)).toEqual(['Nắm rõ thị trường', 'trước khi quyết định']);

  // Buttons ≥ 56 px high with ≥ 20 px text.
  for (const id of ['home-open-chart', 'home-view-markets']) {
    const button = page.getByTestId(id);
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(56);
    expect(parseFloat(await button.evaluate((e) => getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(20);
  }

  // The hero stays dark (hero token) in the light theme as well; pure black, the same as the media's faded bottom.
  const heroBg = await hero.evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(heroBg).toBe('rgb(0, 0, 0)');
  // Light theme (7c4 review, ruling 9): the page turns light, the hero background and its text stay the dark values.
  const heroText = await page.getByTestId('home-title').evaluate((e) => getComputedStyle(e).color);
  await chooseTheme(page, 'light', '/');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(247, 248, 250)');
  await expect(hero).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  await expect(page.getByTestId('home-title')).toHaveCSS('color', heroText);
  await chooseTheme(page, 'dark', '/');
  await expect(hero).toBeVisible();

  // en headline: no line with a single word.
  await setLanguage(page, 'en');
  await expect(page.getByTestId('home-title')).toHaveText('Understand the market before every decision');
  expect(await headlineLines(page)).toEqual(['Understand the market', 'before every decision']);
  for (const line of await headlineLines(page)) expect(line.split(' ').length, `line "${line}"`).toBeGreaterThan(1);

  // The video: attributes, poster and sources (app origin only; WebM first). Reduce motion is on for the whole e2e run:
  // switch it off to get the video (AC-SET-04 covers the reduced case).
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.reload();
  const video = page.getByTestId('hero-video');
  await expect(video).toBeVisible();
  const props = await video.evaluate((v: HTMLVideoElement) => ({
    autoplay: v.autoplay,
    muted: v.muted,
    loop: v.loop,
    playsInline: v.playsInline,
    poster: v.getAttribute('poster'),
    sources: Array.from(v.querySelectorAll('source')).map((s) => ({ src: s.getAttribute('src'), type: s.getAttribute('type') })),
    origin: location.origin,
    ariaHidden: v.getAttribute('aria-hidden'),
  }));
  expect(props).toMatchObject({ autoplay: true, muted: true, loop: true, playsInline: true, ariaHidden: 'true' });
  expect(props.poster).toMatch(/^\/media\/.+\.webp$/);
  expect(props.sources.length).toBeGreaterThanOrEqual(2);
  expect(props.sources[0].type).toContain('webm');
  for (const s of props.sources) expect(new URL(s.src!, props.origin).origin).toBe(props.origin);

  // Headline and buttons are painted above the video (not only "visible"), and the primary button takes a real click.
  await expectHeroContentOnTop(page);

  // Playing → scrolled out of view → paused → back in view → plays again.
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(false);
  await page.getByTestId('site-shell').evaluate((e) => (e.scrollTop = e.scrollHeight));
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  await page.getByTestId('site-shell').evaluate((e) => (e.scrollTop = 0));
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(false);

  // 390×844: no horizontal scroll, headline ≤ 3 lines; the small files are used below 1024 px.
  await setLanguage(page, 'vi');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expectNoSiteOverflow(page, 'home 390');
  expect((await headlineLines(page)).length).toBeLessThanOrEqual(3);
  await expect(page.getByTestId('hero-video')).toHaveAttribute('data-variant', '960');
  await expect(page.getByTestId('hero-video').locator('source').first()).toHaveAttribute('src', '/media/hero-earth-960.webm');
  await expectHeroContentOnTop(page);
  // en at 390: ≤ 3 lines and the headline fits the screen (vi as well).
  const viTitle = (await page.getByTestId('home-title').boundingBox())!;
  expect(viTitle.x).toBeGreaterThanOrEqual(0);
  expect(viTitle.x + viTitle.width).toBeLessThanOrEqual(390);
  await setLanguage(page, 'en');
  await expectNoSiteOverflow(page, 'home 390 en');
  expect((await headlineLines(page)).length).toBeLessThanOrEqual(3);
  const enTitle = (await page.getByTestId('home-title').boundingBox())!;
  expect(enTitle.x).toBeGreaterThanOrEqual(0);
  expect(enTitle.x + enTitle.width).toBeLessThanOrEqual(390);
  await setLanguage(page, 'vi');

  // A real click (no force) on the primary button opens the chart.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByTestId('home-open-chart').click();
  await expect(page).toHaveURL(/\/chart\/BTCUSDT$/);
});
