import { test, expect, type Page } from '@playwright/test';
import { aiCalls } from '../../helpers/ai';
import { setLanguage } from '../../helpers/lang';
import { api, runJob } from '../../helpers/markets';
import { minutesAgo, setFeed } from '../../helpers/news';
import { expectNoSiteOverflow } from '../../helpers/overflow';
import { resetApp } from '../../helpers/reset';

type Article = { id: number; title: string; url: string; summaryVi: string; summaryEn: string; sourceSummary: string; contentStatus: string; contentHtml: string | null; keyPoints: { vi: string[]; en: string[] } };

const PAGE_URL = 'https://www.coindesk.com/mock/pages/network-upgrade';
const FEED_URL = 'https://www.coindesk.com/mock/bitcoin-report';
const BLOCKED_URL = 'https://www.coindesk.com/mock/blocked-article';
const FEED_TITLE = 'Bitcoin report: miners keep their coins';
const PARAGRAPH = 'Bitcoin miners kept most of their coins this week, and the report explains why the costs of power matter more than the price.';
const COVER = 'https://www.coindesk.com/images/cover.png';
/**
 * Hostile on purpose: every part that could run sets `window.hacked`. Starts with the publisher header of article 235
 * (news-ai-fixes §4): source link, line break, cover image, line break, the title again as a link.
 */
const FEED_HTML = `<p><a href="https://www.coindesk.com">CoinDesk</a><br>\n<img src="/images/cover.png" alt=""><br>\n<a href="${FEED_URL}">${FEED_TITLE}</a></p>
<script>window.hacked=1</script><style>body{display:none}</style>
<p onclick="window.hacked=1" style="position:fixed">First paragraph of the feed. ${PARAGRAPH}</p>
<figure><img src="/images/miners.png" onerror="window.hacked=1" onload="window.hacked=1" alt="Miners"><figcaption>Machines in a hall</figcaption></figure>
<h2>Why it matters</h2>${`<p>${PARAGRAPH}</p>`.repeat(8)}
<p><a href="/research/report">The full report</a> and <a href="javascript:window.hacked=1">a bad link</a>.</p>
<iframe srcdoc="<script>parent.hacked=1</script>"></iframe><svg onload="window.hacked=1"><text>Vector</text></svg><form action="https://evil.test"><input name="email"></form>
<img src="data:image/svg+xml,x" onerror="window.hacked=1"><p>Last paragraph of the feed.</p>`;
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

const JOBS = ['news-ingest', 'news-content', 'ai-news-enrich'];
const noindex = (page: Page) => expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');

test.beforeEach(async ({ request }) => resetApp(request));

test('AC-NEWS-06 article full text is fetched once, sanitized and shown', async ({ page, request }) => {
  const pageFetches = async () => (await api<{ urls: string[] }>(request, '/test/news/content-calls')).urls;
  await setFeed(request, 'coindesk', [
    { title: FEED_TITLE, link: FEED_URL, description: 'Short feed summary.', content: FEED_HTML, publishedAt: minutesAgo(10) },
    { title: 'Ethereum network upgrade passes its final test', link: PAGE_URL, description: 'Short page summary.', publishedAt: minutesAgo(20) },
    { title: 'Solana article on a page that refuses bots', link: BLOCKED_URL, description: 'Short blocked summary.', publishedAt: minutesAgo(30) },
  ]);
  for (const source of ['decrypt', 'theblock'] as const) await setFeed(request, source, []);
  for (const job of [...JOBS, 'ai-embed']) await runJob(request, job);
  expect((await pageFetches()).sort()).toEqual([BLOCKED_URL, PAGE_URL].sort()); // the text of the first one came with the feed
  const calls = (await aiCalls(request)).counts;
  expect(calls['news-enrich']).toBe(1);

  const ids = (await api<{ items: { id: number; url: string }[] }>(request, '/news')).items;
  const article = (url: string) => api<Article>(request, `/news/${ids.find((i) => i.url === url)!.id}`);
  const [fromFeed, fromPage, blocked] = [await article(FEED_URL), await article(PAGE_URL), await article(BLOCKED_URL)];
  expect([fromFeed, fromPage, blocked].map((a) => a.contentStatus)).toEqual(['ok', 'ok', 'unavailable']);

  // The pictures of the publisher are answered here: no network in tests.
  const images: { url: string; referer: string | undefined }[] = [];
  await page.route('https://www.coindesk.com/**', async (route) => {
    images.push({ url: route.request().url(), referer: await route.request().headerValue('referer').then((v) => v ?? undefined) });
    await route.fulfill({ contentType: 'image/png', body: PIXEL });
  });
  await page.setViewportSize({ width: 1440, height: 900 });

  for (const [a, coin, texts, srcs, link, title] of [
    [fromFeed, 'BTCUSDT', ['First paragraph of the feed.', 'Why it matters', 'Last paragraph of the feed.'], [COVER, 'https://www.coindesk.com/images/miners.png'], 'https://www.coindesk.com/research/report', FEED_TITLE],
    [fromPage, 'ETHUSDT', ['The Ethereum network upgrade passed', 'What changes for users', 'Both were solved without a restart'], ['https://www.coindesk.com/mock/pages/validators.jpg'], 'https://www.coindesk.com/mock/pages/roadmap', 'Ethereum network upgrade passes its final test'],
  ] as const) {
    await page.goto(`/news/${a.id}`);
    const root = page.getByTestId('page-news-article');
    const body = root.getByTestId('news-article-body');
    await expect(root.locator('h1')).toHaveText(`[vi] ${title}`);
    await expect(root.getByTestId('news-ai-summary')).toHaveText(a.summaryVi);
    const points = root.getByTestId('news-key-points').locator('li');
    await expect(points).toHaveText(a.keyPoints.vi);
    expect(a.keyPoints.vi.length).toBeGreaterThanOrEqual(3);
    expect(a.keyPoints.vi.length).toBeLessThanOrEqual(5);
    await expect(root.getByTestId('news-ai-note')).toHaveText('Tóm tắt tự động bằng AI, có thể chưa chính xác');
    await expect(root.getByRole('heading', { name: 'Nội dung bài viết' })).toBeVisible();
    for (const text of texts) await expect(body).toContainText(text);
    await expect(body).not.toContainText(title); // not repeated below the headline
    await expect(body).not.toContainText('CoinDesk'); // nor the source name of a publisher header
    await expect(root.getByTestId('news-attribution')).toHaveText('Nguồn: CoinDesk. Bản quyền nội dung thuộc về nguồn gốc. Xem bài gốc trên CoinDesk ↗');
    const original = root.getByTestId('news-original-link');
    await expect(original).toHaveAttribute('href', a.url);
    for (const absent of ['news-source-summary', 'news-read-original']) await expect(root.getByTestId(absent)).toHaveCount(0);
    await noindex(page);

    // Order on the page.
    const order = [root.locator('h1'), root.getByTestId('news-ai-summary'), points.first(), root.getByTestId('news-ai-note'), root.getByTestId(`news-coin-${coin}`), root.getByRole('heading', { name: 'Nội dung bài viết' }), body, original, root.getByTestId('news-related')];
    const tops: number[] = [];
    for (const part of order) tops.push((await part.boundingBox())!.y);
    expect(tops).toEqual([...tops].sort((x, y) => x - y));

    // Images (the cover image of a publisher header stays, first) and links.
    const imgs = body.locator('img');
    await expect(imgs).toHaveCount(srcs.length);
    for (const [i, image] of srcs.entries()) {
      const img = imgs.nth(i);
      await expect(img).toHaveAttribute('src', image);
      await expect(img).toHaveAttribute('loading', 'lazy');
      await expect(img).toHaveAttribute('referrerpolicy', 'no-referrer');
      await img.scrollIntoViewIfNeeded();
      await expect.poll(() => img.evaluate((e: HTMLImageElement) => e.naturalWidth)).toBe(1);
      expect(images.find((x) => x.url === image)).toEqual({ url: image, referer: undefined });
    }
    if (a === fromFeed) await expect(body.locator(':scope > *').first()).toHaveText(''); // the header block keeps only its image
    const links = body.locator('a');
    await expect(links).toHaveCount(1); // the javascript: link is plain text
    await expect(links).toHaveAttribute('href', link);
    for (const l of [links, original]) {
      await expect(l).toHaveAttribute('target', '_blank');
      expect((await l.getAttribute('rel'))!.split(' ').sort()).toEqual(['nofollow', 'noopener', 'noreferrer']);
    }

    // Nothing that could run is left, and nothing ran.
    await expect(body.locator('script, style, iframe, form, input, button, svg, object, embed')).toHaveCount(0);
    const attributes = await body.locator('*').evaluateAll((els) => [...new Set(els.flatMap((e) => e.getAttributeNames()))].sort());
    expect(attributes).toEqual(['alt', 'href', 'loading', 'referrerpolicy', 'rel', 'src', 'target']);
    await body.locator('p').first().click();
    expect(await page.evaluate(() => 'hacked' in window)).toBe(false);

    // Readable: 18 px, line height 1.75, at most 720 px wide; no sideways scrolling on a phone.
    expect(await body.evaluate((e) => [getComputedStyle(e).fontSize, getComputedStyle(e).lineHeight])).toEqual(['18px', '31.5px']);
    expect((await body.boundingBox())!.width).toBeLessThanOrEqual(720);
    // Tabular numbers would give the hyphen the width of a digit: "24 - hour".
    for (const text of [body, root.getByTestId('news-ai-summary'), points.first()]) expect(await text.evaluate((e) => getComputedStyle(e).fontVariantNumeric)).toBe('normal');
    await page.setViewportSize({ width: 390, height: 844 });
    await expectNoSiteOverflow(page);
    await page.setViewportSize({ width: 1440, height: 900 });
  }

  // The page that refused us: the publisher's summary and the button to the original.
  await page.goto(`/news/${blocked.id}`);
  await expect(page.getByTestId('news-source-summary')).toHaveText('Short blocked summary.');
  await expect(page.getByTestId('news-read-original')).toHaveText('Đọc bài gốc ↗');
  await expect(page.getByTestId('news-read-original')).toHaveAttribute('href', BLOCKED_URL);
  await expect(page.getByTestId('news-ai-summary')).toHaveText(blocked.summaryVi);
  for (const absent of ['news-article', 'news-article-body', 'news-key-points', 'news-attribution']) await expect(page.getByTestId(absent)).toHaveCount(0);
  await noindex(page);

  // English.
  await page.goto(`/news/${fromPage.id}`);
  await setLanguage(page, 'en');
  await expect(page.getByRole('heading', { name: 'Article', exact: true })).toBeVisible();
  await expect(page.getByTestId('news-ai-summary')).toHaveText(fromPage.summaryEn);
  await expect(page.getByTestId('news-key-points').locator('li')).toHaveText(fromPage.keyPoints.en);
  await expect(page.getByTestId('news-original-link')).toHaveText('View the original on CoinDesk ↗');

  // Once only: the jobs again and all the page views above cost nothing.
  for (const job of JOBS) await runJob(request, job);
  for (const a of [fromFeed, fromPage, blocked]) {
    await page.goto(`/news/${a.id}`);
    await expect(page.getByTestId('news-ai-summary')).toBeVisible();
  }
  expect(await pageFetches()).toHaveLength(2);
  expect((await aiCalls(request)).counts).toEqual(calls);
  expect((await article(FEED_URL)).contentHtml).toBe(fromFeed.contentHtml);

  // Outside the article page search engines are not turned away.
  await page.getByRole('link', { name: 'News', exact: true }).first().click();
  await expect(page.getByTestId('page-news')).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
});
