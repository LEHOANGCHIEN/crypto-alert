import { test, expect } from '@playwright/test';
import { aiCalls, failNextAi, setAiBudget } from '../../helpers/ai';
import { DEMO } from '../../helpers/auth';
import { ApiUser, errorCode } from '../../helpers/community';
import { setLanguage } from '../../helpers/lang';
import { api, runJob } from '../../helpers/markets';
import { minutesAgo, setFeed } from '../../helpers/news';
import { resetApp } from '../../helpers/reset';
import { appToast } from '../../helpers/toast';

type Article = { id: number; url: string; titleVi: string | null; contentStatus: string; contentHtml: string | null; contentHtmlVi: string | null; translatable: boolean };

const REPORT = 'https://www.coindesk.com/research/miners-report';
const PARAGRAPH = 'Bitcoin miners kept most of their coins this week, and the report explains why the cost of power matters more than the price.';
const content = (topic: string) =>
  `<h2>${topic}</h2>${`<p>${PARAGRAPH}</p>`.repeat(7)}<p>Read <a href="${REPORT}">the full report</a> for the numbers.</p><p>Last paragraph about ${topic}.</p>`;
const ITEMS = [
  { title: 'Miners keep their coins as power costs rise', link: 'https://www.coindesk.com/mock/translate-a', topic: 'Power costs' },
  { title: 'Hashrate climbs to a new record this month', link: 'https://www.coindesk.com/mock/translate-b', topic: 'Hashrate' },
  { title: 'Mining pools change their payout rules', link: 'https://www.coindesk.com/mock/translate-c', topic: 'Payout rules' },
];

const translateCalls = async (request: Parameters<typeof aiCalls>[0]) => (await aiCalls(request)).counts['news-translate'];

test.beforeEach(async ({ request }) => resetApp(request));

test('AC-NEWS-07 article translated on demand once', async ({ page, request, browser, baseURL }) => {
  await setFeed(request, 'coindesk', ITEMS.map((it, i) => ({ title: it.title, link: it.link, description: 'Short summary.', content: content(it.topic), publishedAt: minutesAgo(10 + i) })));
  for (const source of ['decrypt', 'theblock'] as const) await setFeed(request, source, []);
  for (const job of ['news-ingest', 'news-content', 'ai-news-enrich']) await runJob(request, job);
  const list = (await api<{ items: { id: number; url: string }[] }>(request, '/news')).items;
  const [a, b, c] = ITEMS.map((it) => list.find((x) => x.url === it.link)!.id);
  const article = (id: number) => api<Article>(request, `/news/${id}`);
  expect(await article(a)).toMatchObject({ contentStatus: 'ok', contentHtmlVi: null, translatable: true });
  expect(await translateCalls(request)).toBe(0);

  await page.setViewportSize({ width: 1440, height: 900 });
  const root = page.getByTestId('page-news-article');
  const body = root.getByTestId('news-article-body');
  const label = root.getByTestId('news-original-label');
  const button = root.getByTestId('news-translate');
  const note = root.getByTestId('news-translation-note');
  const toggle = root.getByTestId('news-translation-toggle');
  const showsOriginal = async () => {
    await expect(label).toHaveText('Nguyên văn tiếng Anh từ CoinDesk');
    await expect(note).toHaveCount(0);
    await expect(body).toHaveAttribute('lang', 'en');
    await expect(body).toContainText(PARAGRAPH);
    await expect(body).not.toContainText('[vi]');
  };
  const showsTranslation = async () => {
    await expect(note).toHaveText('Bản dịch tự động bằng AI, có thể chưa chính xác');
    await expect(label).toHaveCount(0);
    await expect(button).toHaveCount(0);
    await expect(body).toHaveAttribute('lang', 'vi');
    await expect(body.locator('p').first()).toHaveText(`[vi] ${PARAGRAPH}`);
    await expect(body.locator('a')).toHaveAttribute('href', REPORT);
    await expect(toggle).toHaveText('Xem nguyên văn');
  };

  // A guest sees the original with its source and the button, which leads to the login page and back.
  await page.goto(`/news/${a}`);
  await showsOriginal();
  await expect(button).toHaveText('Dịch bài này sang tiếng Việt');
  const order = [root.getByRole('heading', { name: 'Nội dung bài viết' }), label, body];
  const tops: number[] = [];
  for (const part of order) tops.push((await part.boundingBox())!.y);
  expect(tops).toEqual([...tops].sort((x, y) => x - y));
  await button.click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('page-login')).toBeVisible();
  expect(await translateCalls(request)).toBe(0);
  await page.getByTestId('field-email').fill(DEMO.email);
  await page.getByTestId('field-password').fill(DEMO.password);
  await page.getByTestId('submit-login').click();
  await expect(page).toHaveURL(new RegExp(`/news/${a}$`));
  await expect(page.getByTestId('page-news-article')).toBeVisible();

  // The click: "Đang dịch…" while the server works, then the Vietnamese text in place, without loading the page again.
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route('**/api/v1/news/*/translate', async (route) => {
    await held;
    await route.continue();
  });
  await page.evaluate(() => ((window as unknown as { marker: number }).marker = 1));
  await button.click();
  await expect(button).toHaveText('Đang dịch…');
  await expect(button).toBeDisabled();
  await expect(button).toHaveAttribute('aria-busy', 'true');
  await expect(body).toContainText(PARAGRAPH); // the page stays usable meanwhile
  release();
  await showsTranslation();
  await page.unroute('**/api/v1/news/*/translate');
  expect(await translateCalls(request)).toBe(1);
  const { payloads } = await aiCalls(request);
  const sent = payloads.filter((p) => p.task === 'news-translate').map((p) => JSON.parse(p.input) as Record<string, string>);
  const stored = await article(a);
  expect(sent).toEqual([{ html: stored.contentHtml }]); // only the article text, nothing about the user
  expect(stored.contentHtmlVi).not.toBeNull();

  // "Xem nguyên văn" and back: the URL changes, the page does not reload.
  await toggle.click();
  await expect(page).toHaveURL(new RegExp(`/news/${a}\\?original=1$`));
  await showsOriginal();
  await expect(toggle).toHaveText('Xem bản dịch');
  await toggle.click();
  await expect(page).toHaveURL(new RegExp(`/news/${a}$`));
  await showsTranslation();
  expect(await page.evaluate(() => (window as unknown as { marker?: number }).marker)).toBe(1);

  // Reloading, a guest in another browser, and another user opening or clicking: the stored text, no provider call.
  await page.reload();
  await showsTranslation();
  await page.goto(`/news/${a}?original=1`);
  await showsOriginal();
  const guestContext = await browser.newContext({ baseURL });
  const guest = await guestContext.newPage();
  await guest.goto(`/news/${a}`);
  await expect(guest.getByTestId('news-translation-note')).toBeVisible();
  await expect(guest.getByTestId('news-article-body').locator('p').first()).toHaveText(`[vi] ${PARAGRAPH}`);
  await guestContext.close();
  const bob = await ApiUser.create('Bob Reader');
  expect(await bob.ok<{ contentHtmlVi: string }>('POST', `/news/${a}/translate`)).toEqual({ contentHtmlVi: stored.contentHtmlVi, titleVi: `[vi] ${ITEMS[0].title}` });
  expect(await translateCalls(request)).toBe(1);

  // Two users clicking the same new article at the same time share one translation.
  const carol = await ApiUser.create('Carol Reader');
  const [fromBob, fromCarol] = await Promise.all([bob.ok('POST', `/news/${b}/translate`), carol.ok('POST', `/news/${b}/translate`)]);
  expect(fromBob).toEqual(fromCarol);
  expect(await translateCalls(request)).toBe(2);

  // An answer that changes the tags or a link is not stored: a translated message, the button again, nothing saved.
  await page.goto(`/news/${c}`);
  await expect(page.getByTestId('page-news-article')).toBeVisible();
  for (const [mode, calls] of [['html', 3], ['link', 4]] as const) {
    await failNextAi(request, 'news-translate', 1, mode);
    await button.click();
    await expect(appToast(page).last()).toHaveText('Dịch vụ dịch đang bận, vui lòng thử lại sau');
    await expect(button).toHaveText('Dịch bài này sang tiếng Việt');
    await expect(button).toBeEnabled();
    expect((await article(c)).contentHtmlVi).toBeNull();
    expect(await translateCalls(request)).toBe(calls);
    await page.reload();
    await showsOriginal();
  }

  // An article without a Vietnamese title yet (not enriched): the same single call translates the title too (news-ai-fixes §3);
  // the headline changes without loading the page again, and the title is stored.
  const d = { title: 'Miners sell fewer coins than last year', link: 'https://www.coindesk.com/mock/translate-d', topic: 'Selling' };
  await setFeed(request, 'coindesk', [...ITEMS, d].map((it, i) => ({ title: it.title, link: it.link, description: 'Short summary.', content: content(it.topic), publishedAt: minutesAgo(10 + i) })));
  for (const job of ['news-ingest', 'news-content']) await runJob(request, job);
  const dId = (await api<{ items: { id: number; url: string }[] }>(request, '/news')).items.find((x) => x.url === d.link)!.id;
  expect(await article(dId)).toMatchObject({ titleVi: null, translatable: true });
  const headline = root.locator('h1[data-testid="news-headline"]');
  await page.goto(`/news/${dId}`);
  await expect(headline).toHaveText(d.title);
  await page.evaluate(() => ((window as unknown as { marker: number }).marker = 2));
  await button.click();
  await showsTranslation();
  await expect(headline).toHaveText(`[vi] ${d.title}`);
  await expect(root.getByTestId('news-original-title')).toHaveText(d.title);
  expect(await page.evaluate(() => (window as unknown as { marker?: number }).marker)).toBe(2);
  expect(await translateCalls(request)).toBe(5);
  const titled = (await aiCalls(request)).payloads.filter((p) => p.task === 'news-translate').at(-1)!;
  expect(JSON.parse(titled.input)).toEqual({ title: d.title, html: (await article(dId)).contentHtml });
  expect((await article(dId)).titleVi).toBe(`[vi] ${d.title}`);

  // Budget 0: no button, the source label stays; the API refuses too. Stored translations stay in use.
  await setAiBudget(request, 'llm:news-translate', 0);
  await page.goto(`/news/${c}`); // the untranslated article (the page is on the translated one now)
  await showsOriginal();
  await expect(button).toHaveCount(0);
  expect((await article(c)).translatable).toBe(false);
  expect(await errorCode(await carol.send('POST', `/news/${c}/translate`), 409)).toBe('NEWS_NOT_TRANSLATABLE');
  await page.goto(`/news/${a}`);
  await showsTranslation();
  expect(await translateCalls(request)).toBe(5);

  // English UI: unchanged (the original, no label, no button, no toggle).
  await expect(page.getByTestId('user-menu')).toBeVisible(); // session restored after the reload: it applies the account language (vi) once and would undo the click
  await setLanguage(page, 'en');
  await expect(root.getByRole('heading', { name: 'Article', exact: true })).toBeVisible();
  await expect(body).toHaveAttribute('lang', 'en');
  await expect(body).toContainText(PARAGRAPH);
  for (const id of ['news-original-label', 'news-translate', 'news-translation-note', 'news-translation-toggle']) await expect(root.getByTestId(id)).toHaveCount(0);
  await bob.close();
  await carol.close();
});

