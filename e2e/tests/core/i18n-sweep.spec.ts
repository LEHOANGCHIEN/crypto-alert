import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { loginViaUi } from '../../helpers/auth';
import { ApiUser, publishIdea, setRole, signUp } from '../../helpers/community';
import { setLanguage } from '../../helpers/lang';
import { prepareNews } from '../../helpers/news';
import { resetApp } from '../../helpers/reset';

test.beforeEach(async ({ request }) => resetApp(request));

const SRC = join(__dirname, '../../../frontend/src');
const NAMESPACES = Object.keys(JSON.parse(readFileSync(join(SRC, 'shared/i18n/locales/vi.json'), 'utf8')) as object);
/** A key shown instead of its text (`alerts.form.title`), or a placeholder nobody filled. */
const RAW_KEY = new RegExp(`(?<![\\w./@-])(${NAMESPACES.join('|')})\\.[A-Za-z]\\w*(\\.\\w+)*|\\{\\{`);
const VIETNAMESE = /[À-ÃÈ-ÊÌÍÒ-ÕÙÚÝà-ãè-êìíò-õùúýĂăĐđĨĩŨũƠơƯưẠ-ỹ]/;

/** The only Vietnamese allowed in English mode, each tied to a test id (listed in TRACEABILITY, AC-I18N-02). */
const ALLOWED: [testId: RegExp, text: string][] = [
  [/^settings-language-vi$/, 'Tiếng Việt'],
  [/^lang-toggle$/, 'Tiếng Việt'],
  [/^(footer|contact)-social-[a-z]+$/, 'Lê Hoàng Chiến'],
];
/** Routes that only send the visitor somewhere else. */
const REDIRECTS = ['/me/settings', '/me/notifications', '/trade/:symbol', '/coin/:symbol'];

type State = {
  /** The path pattern in `router.tsx`, exactly as written there. */
  route?: string;
  path: string;
  /** Test id that proves the state is on screen. */
  ready: string;
  act?: (page: Page) => Promise<void>;
  /** Undoes what would stay open on the next page. */
  after?: (page: Page) => Promise<void>;
  /** Narrow screen for this state only. */
  mobile?: boolean;
  /** Only in the English pass (a request that counts against the 5-per-minute login limit). */
  englishOnly?: boolean;
};

type Shown = { s: string; testIds: string[] };

/** Every visible text of the page, and the texts people get from tooltips and screen readers. */
const shownStrings = (page: Page): Promise<Shown[]> =>
  page.evaluate(() => {
    const out: Shown[] = [];
    const testIds = (el: Element) => {
      const ids: string[] = [];
      for (let e: Element | null = el; e; e = e.parentElement) if (e.getAttribute('data-testid')) ids.push(e.getAttribute('data-testid')!);
      return ids;
    };
    const add = (el: Element, s: string | null) => {
      if (s?.trim()) out.push({ s: s.trim().normalize('NFC'), testIds: testIds(el) });
    };
    for (const el of document.body.querySelectorAll('*')) {
      if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue;
      // Options are drawn by their select; `display: contents` elements have no box of their own.
      let box: Element = el.closest('select') ?? el;
      while (getComputedStyle(box).display === 'contents' && box.parentElement) box = box.parentElement;
      if (!box.checkVisibility({ visibilityProperty: true })) continue;
      for (const n of el.childNodes) if (n.nodeType === Node.TEXT_NODE) add(el, n.textContent);
      for (const a of ['placeholder', 'title', 'aria-label', 'alt']) add(el, el.getAttribute(a));
    }
    add(document.documentElement, document.title);
    return out;
  });

async function expectTranslated(page: Page, lang: 'vi' | 'en', label: string): Promise<void> {
  await expect(page.locator('html'), label).toHaveAttribute('lang', lang);
  const shown = await shownStrings(page);
  expect(shown.length, `${label}: the page has text`).toBeGreaterThan(5);
  const rawKeys = shown.filter((x) => RAW_KEY.test(x.s)).map((x) => x.s);
  expect.soft(rawKeys, `${lang} ${label}: raw i18n keys`).toEqual([]);
  if (lang !== 'en') return;
  const vietnamese = shown
    .filter((x) => VIETNAMESE.test(ALLOWED.reduce((s, [id, text]) => (x.testIds.some((t) => id.test(t)) ? s.replace(text, '') : s), x.s)))
    .map((x) => `${x.s} [${x.testIds[0] ?? ''}]`);
  expect.soft(vietnamese, `en ${label}: Vietnamese text`).toEqual([]);
}

async function sweep(page: Page, lang: 'vi' | 'en', states: State[]): Promise<void> {
  for (const state of states) {
    if (state.englishOnly && lang !== 'en') continue;
    const label = `${state.path}${state.act ? ' (with action)' : ''}`;
    await test.step(`${lang} ${label}`, async () => {
      if (state.mobile) await page.setViewportSize({ width: 390, height: 844 });
      // Leaving the page first makes a change of the #fragment alone load the page again.
      await page.goto('about:blank');
      await page.goto(state.path, { waitUntil: 'networkidle' });
      await state.act?.(page);
      await expect(page.getByTestId(state.ready).first(), label).toBeVisible();
      await expectTranslated(page, lang, label);
      await state.after?.(page);
      if (state.mobile) await page.setViewportSize({ width: 1440, height: 900 });
    });
  }
}

const click = (testId: string) => (page: Page) => page.getByTestId(testId).first().click();

test('AC-I18N-02 every visible text switches to English', async ({ page, browser, request }) => {
  test.setTimeout(240_000); // about 90 page states, each loaded and read in both languages

  // --- Content with plain ASCII names, so any Vietnamese on an English page is the app's own. ---
  await prepareNews(request);
  const author = await ApiUser.create('Alex Carter');
  const idea = await publishIdea(author, { title: 'BTC breakout watch', body: 'Price holds above support while volume shrinks.' });
  const mind = await author.ok<{ id: number }>('POST', '/minds', { symbol: 'BTCUSDT', body: 'Watching the daily close' });
  const reporter = await ApiUser.create('Sam Lee');
  await reporter.ok('POST', '/reports', { targetType: 'mind', targetId: mind.id, reason: 'spam' });
  const news = (await (await request.get('/api/v1/news')).json()) as { data: { items: { id: number }[] } };
  const profile = `/u/${author.me.username}`;
  const coin = '/symbols/BTCUSDT';

  const guest: State[] = [
    { route: '/', path: '/', ready: 'page-home' },
    { route: '/markets/crypto', path: '/markets/crypto', ready: 'page-markets' },
    { route: '/screener', path: '/screener', ready: 'screener-table' },
    { route: '/heatmap', path: '/heatmap', ready: 'page-heatmap' },
    { route: '/news', path: '/news', ready: 'page-news' },
    { route: '/news/:id', path: `/news/${news.data.items[0].id}`, ready: 'page-news-article' },
    { route: '/ideas', path: '/ideas', ready: 'page-ideas' },
    { route: '/ideas/:id', path: `/ideas/${idea.id}`, ready: 'page-idea' },
    { route: '/minds', path: '/minds', ready: 'page-minds' },
    { route: '/minds/:id', path: `/minds/${mind.id}`, ready: 'page-mind' },
    { route: '/u/:username', path: profile, ready: 'page-profile' },
    { route: 'minds', path: `${profile}/minds`, ready: 'page-profile' },
    { route: 'followers', path: `${profile}/followers`, ready: 'page-profile' },
    { route: 'following', path: `${profile}/following`, ready: 'page-profile' },
    { route: '*', path: `${profile}/nothing`, ready: 'page-not-found' },
    { route: '/symbols/:symbol', path: coin, ready: 'coin-page' },
    { route: 'technicals', path: `${coin}/technicals`, ready: 'tech-tab' },
    { route: 'seasonals', path: `${coin}/seasonals`, ready: 'seasonals' },
    { route: 'pairs', path: `${coin}/pairs`, ready: 'pairs-table' },
    { route: 'derivatives', path: `${coin}/derivatives`, ready: 'deriv-tab' },
    { route: 'news', path: `${coin}/news`, ready: 'coin-page' },
    { route: 'community', path: `${coin}/community`, ready: 'coin-page' },
    { path: `${coin}/nothing`, ready: 'coin-page' },
    { path: '/symbols/NOPEUSDT', ready: 'coin-not-found' },
    { route: '/chart/:symbol', path: '/chart/BTCUSDT', ready: 'chart-root' },
    { path: '/chart/BTCUSDT', ready: 'search-dialog', act: click('chart-pair-select') },
    { path: '/chart/BTCUSDT', ready: 'indicators-menu', act: click('indicators-button') },
    { path: '/chart/NOPEUSDT', ready: 'chart-not-found' },
    { route: '/login', path: '/login', ready: 'error-email', act: click('submit-login') },
    {
      path: '/login',
      ready: 'form-error',
      englishOnly: true,
      act: async (p) => {
        await p.getByTestId('field-email').fill('demo@example.com');
        await p.getByTestId('field-password').fill('Wrong1234');
        await p.getByTestId('submit-login').click();
      },
    },
    { route: '/register', path: '/register', ready: 'error-email', act: click('submit-register') },
    { route: '/forgot-password', path: '/forgot-password', ready: 'error-email', act: click('forgot-submit') },
    { route: '/reset-password', path: '/reset-password#token=bad', ready: 'reset-invalid' },
    { route: '/verify-email', path: '/verify-email#token=bad', ready: 'verify-invalid' },
    ...['about', 'faq', 'contact', 'community-rules'].map((id) => ({ route: `/${id}`, path: `/${id}`, ready: `static-${id}` })),
    ...['terms', 'privacy', 'cookies', 'disclaimer'].map((id) => ({ route: `/legal/${id}`, path: `/legal/${id}`, ready: `static-${id}` })),
    { route: '/status', path: '/status', ready: 'sys-status' },
    { path: '/no-such-page', ready: 'page-not-found' },
    { path: '/', ready: 'nav-products-panel', act: click('nav-products') },
    { path: '/', ready: 'nav-markets-panel', act: click('nav-markets') },
    { path: '/', ready: 'nav-community-panel', act: click('nav-community') },
    { path: '/', ready: 'nav-news-panel', act: click('nav-news') },
    { path: '/', ready: 'nav-main', act: click('nav-menu-button'), mobile: true },
  ];

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByTestId('page-home')).toBeVisible();
  await setLanguage(page, 'en');
  await sweep(page, 'en', guest);
  await page.goto('/');
  await expect(page.getByTestId('page-home')).toBeVisible();
  await setLanguage(page, 'vi');
  await sweep(page, 'vi', guest);

  // --- The demo user of the seed: data, forms, panels, toasts; admin for the moderation queue. ---
  await setRole(request, 'demo@example.com', 'admin');
  await loginViaUi(page);
  const signedIn: State[] = [
    { route: '/account', path: '/account', ready: 'page-account' },
    {
      path: '/account',
      ready: 'toast',
      act: (p) => p.getByTestId('save-profile').click(),
    },
    { route: '/settings', path: '/settings', ready: 'page-settings' },
    { route: '/watchlist', path: '/watchlist', ready: 'page-watchlist' },
    { route: '/alerts', path: '/alerts', ready: 'alerts-table' },
    {
      path: '/alerts',
      ready: 'error-dialogSymbol',
      act: async (p) => {
        await p.getByTestId('alerts-new-button').click();
        await p.getByTestId('field-dialogSymbol').fill('NOPEUSDT');
        await p.getByTestId('dialog-submit').click();
      },
    },
    { route: '/notifications', path: '/notifications', ready: 'notifications-page-list' },
    { path: '/', ready: 'notifications-panel', act: click('bell') },
    { path: '/', ready: 'menu-logout', act: click('user-menu') },
    { route: '/assistant', path: '/assistant', ready: 'assistant-page' },
    {
      path: '/',
      ready: 'assistant-answer',
      act: async (p) => {
        await p.getByTestId('assistant-button').click();
        await p.getByTestId('assistant-new').click();
        await p.getByTestId('assistant-input').fill('BTC price?');
        await p.getByTestId('assistant-send').click();
        await expect(p.getByTestId('assistant-answer').first()).toBeVisible();
      },
      after: click('assistant-close'), // the panel stays open across page loads
    },
    { route: '/ideas/new', path: '/ideas/new', ready: 'page-idea-new' },
    {
      path: '/chart/BTCUSDT',
      ready: 'idea-form',
      act: async (p) => {
        await expect(p.getByTestId('chart-root')).toHaveAttribute('data-visible-range', /^\d+,\d+$/);
        await p.getByTestId('chart-publish').click();
        await p.getByTestId('idea-submit').click();
        await expect(p.getByTestId('error-title')).toBeVisible();
      },
    },
    { route: '/me/ideas', path: '/me/ideas', ready: 'page-my-ideas' },
    { route: '/me/moderation', path: '/me/moderation', ready: 'page-moderation' },
  ];
  await setLanguage(page, 'en');
  await sweep(page, 'en', signedIn);
  await page.goto('/');
  await expect(page.getByTestId('user-menu')).toBeVisible();
  await setLanguage(page, 'vi');
  await sweep(page, 'vi', signedIn);

  // --- A new account: every empty state. ---
  const fresh = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const empty = await fresh.newPage();
  await signUp(empty, 'Nina Park');
  await empty.goto('/');
  await expect(empty.getByTestId('user-menu')).toBeVisible();
  const emptyStates: State[] = [
    { path: '/watchlist', ready: 'page-watchlist' },
    { path: '/alerts', ready: 'alerts-page-empty' },
    { path: '/notifications', ready: 'notifications-page-empty' },
    { path: '/', ready: 'notifications-empty', act: click('bell') },
    { path: '/me/ideas', ready: 'page-my-ideas' },
    { path: '/assistant', ready: 'assistant-page' },
  ];
  await setLanguage(empty, 'en');
  await sweep(empty, 'en', emptyStates);
  await empty.goto('/');
  await expect(empty.getByTestId('user-menu')).toBeVisible();
  await setLanguage(empty, 'vi');
  await sweep(empty, 'vi', emptyStates);

  // --- The public demo account: its banner (short on phones) and the button that signs in to it. ---
  expect((await request.post('/api/v1/test/demo/flag', { data: { email: 'demo@example.com', isDemo: true } })).ok()).toBe(true);
  const banner: State[] = [
    { path: '/', ready: 'demo-banner-short', mobile: true },
    { path: '/chart/BTCUSDT', ready: 'demo-banner-short', mobile: true },
    { path: '/', ready: 'demo-banner-full' },
  ];
  await page.goto('/');
  await expect(page.getByTestId('user-menu')).toBeVisible();
  await setLanguage(page, 'en');
  await sweep(page, 'en', banner);
  await page.goto('/');
  await expect(page.getByTestId('user-menu')).toBeVisible();
  await setLanguage(page, 'vi');
  await sweep(page, 'vi', banner);

  expect((await request.post('/api/v1/test/demo/enabled', { data: { enabled: true } })).ok()).toBe(true);
  const visitor = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const door = await visitor.newPage();
  await door.goto('/login');
  await expect(door.getByTestId('demo-login')).toBeVisible();
  await setLanguage(door, 'en');
  await sweep(door, 'en', [{ path: '/login', ready: 'demo-login' }]);
  await door.goto('/login');
  await expect(door.getByTestId('demo-login')).toBeVisible();
  await setLanguage(door, 'vi');
  await sweep(door, 'vi', [{ path: '/login', ready: 'demo-login' }]);
  await visitor.close();

  // --- No route was forgotten. ---
  const router = readFileSync(join(SRC, 'app/router.tsx'), 'utf8');
  const routes = new Set([...router.matchAll(/path: '([^']+)'/g)].map((m) => m[1]));
  const covered = new Set([...guest, ...signedIn].flatMap((s) => (s.route ? [s.route] : [])).concat(REDIRECTS));
  expect([...routes].sort()).toEqual([...covered].sort());

  await Promise.all([author.close(), reporter.close(), fresh.close()]);
});
