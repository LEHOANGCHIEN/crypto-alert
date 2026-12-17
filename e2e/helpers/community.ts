import { createHash } from 'node:crypto';
import { expect, request as playwrightRequest, type APIRequestContext, type APIResponse, type Browser, type Locator, type Page } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import { pngImage } from '../../backend/test/helpers/images';

const TEST_DB = process.env.TEST_DATABASE_URL ?? 'postgresql://app:app@localhost:5432/crypto_alert_test';
const BASE_URL = 'http://localhost:3100';
export const PASSWORD = 'Passw0rdX1';

/** Direct access to the test database, for data no visitor can create (past dates, many rows). Never another database. */
export async function withDb<T>(run: (db: PrismaClient) => Promise<T>): Promise<T> {
  if (!new URL(TEST_DB).pathname.endsWith('_test')) throw new Error('withDb only runs against a database whose name ends with _test');
  const db = new PrismaClient({ datasources: { db: { url: TEST_DB } } });
  try {
    return await run(db);
  } finally {
    await db.$disconnect();
  }
}

export type Person = { email: string; username: string; displayName: string };
const emailOf = (displayName: string) => `${displayName.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@example.com`;

async function post(request: APIRequestContext, path: string, data: object): Promise<void> {
  const res = await request.post(`/api/v1/test/users/${path}`, { data });
  if (!res.ok()) throw new Error(`test/users/${path} failed: HTTP ${res.status()}`);
}
export const setRole = (request: APIRequestContext, email: string, role: 'user' | 'admin') => post(request, 'role', { email, role });
export const verifyEmail = (request: APIRequestContext, email: string) => post(request, 'verify-email', { email });

async function register(request: APIRequestContext, displayName: string, verified: boolean, email = emailOf(displayName)): Promise<{ person: Person; token: string }> {
  const res = await request.post('/api/v1/auth/register', { data: { email, password: PASSWORD, displayName } });
  expect(res.status(), `register ${email}`).toBe(201);
  const { accessToken, user } = ((await res.json()) as { data: { accessToken: string; user: Person } }).data;
  if (verified) await verifyEmail(request, email);
  return { person: { email, username: user.username, displayName }, token: accessToken };
}

/** Creates an account whose session belongs to the browser of `page`: the next page load is logged in (no login form, no login limit). */
export const signUp = async (page: Page, displayName: string, opts: { verified?: boolean; email?: string } = {}): Promise<Person> =>
  (await register(page.request, displayName, opts.verified ?? true, opts.email)).person;

/** A person who only uses the API, in a session of their own. Renews the access token (5 s in e2e) like the app does. */
export class ApiUser {
  private constructor(
    private readonly http: APIRequestContext,
    readonly me: Person,
    private token: string,
  ) {}

  static async create(displayName: string, opts: { verified?: boolean } = {}): Promise<ApiUser> {
    const http = await playwrightRequest.newContext({ baseURL: BASE_URL });
    const { person, token } = await register(http, displayName, opts.verified ?? true);
    return new ApiUser(http, person, token);
  }

  /** A session of the public demo account through its button endpoint (needs `POST /test/demo/enabled`). */
  static async demo(): Promise<ApiUser> {
    const http = await playwrightRequest.newContext({ baseURL: BASE_URL });
    const res = await http.post('/api/v1/auth/demo');
    expect(res.ok(), 'demo login').toBe(true);
    const { accessToken, user } = ((await res.json()) as { data: { accessToken: string; user: Person } }).data;
    return new ApiUser(http, user, accessToken);
  }

  /** A second session of somebody who already has an account (like another device). */
  static async login(person: Person): Promise<ApiUser> {
    const http = await playwrightRequest.newContext({ baseURL: BASE_URL });
    const res = await http.post('/api/v1/auth/login', { data: { email: person.email, password: PASSWORD } });
    expect(res.ok(), `login ${person.email}`).toBe(true);
    return new ApiUser(http, person, ((await res.json()) as { data: { accessToken: string } }).data.accessToken);
  }

  async send(method: string, path: string, body?: object | { multipart: Record<string, string | { name: string; mimeType: string; buffer: Buffer }> }): Promise<APIResponse> {
    const go = () =>
      this.http.fetch(`/api/v1${path}`, {
        method,
        headers: { Authorization: `Bearer ${this.token}` },
        ...(body && 'multipart' in body ? { multipart: body.multipart } : { data: body }),
      });
    const res = await go();
    if (res.status() !== 401) return res;
    await this.renew();
    return go();
  }

  /** New access token; also picks up a changed role. */
  async renew(): Promise<void> {
    const refreshed = await this.http.post('/api/v1/auth/refresh');
    expect(refreshed.ok(), 'refresh').toBe(true);
    this.token = ((await refreshed.json()) as { data: { accessToken: string } }).data.accessToken;
  }

  /** Sends and returns `data`; fails the test on an error answer. */
  async ok<T>(method: string, path: string, body?: Parameters<ApiUser['send']>[2]): Promise<T> {
    const res = await this.send(method, path, body);
    if (!res.ok()) throw new Error(`${method} ${path} → HTTP ${res.status()} ${await res.text()}`);
    return ((await res.json()) as { data: T }).data;
  }

  close = () => this.http.dispose();
}

/** `error.code` of an answer that must have this status. */
export async function errorCode(res: APIResponse, status: number): Promise<string> {
  expect(res.status(), await res.text()).toBe(status);
  return ((await res.json()) as { error: { code: string } }).error.code;
}

export const IDEA_BODY = 'Giá đang tích lũy quanh vùng hỗ trợ, khối lượng giảm dần và RSI phân kỳ dương trên khung 4 giờ. Tôi chờ giá phá vỡ kháng cự với khối lượng lớn.';
export const chartState = (symbol = 'BTCUSDT', over: object = {}) => ({
  v: 1, symbol, interval: '4h', chartType: 'candles',
  indicators: { ma: [{ period: 7, enabled: true }, { period: 25, enabled: true }, { period: 99, enabled: true }], rsi: false, macd: false, volume: true },
  range: { from: 1_790_000_000, to: 1_791_000_000 },
  ...over,
}); // prettier-ignore

type IdeaInput = { title: string; body?: string; symbol?: string; direction?: 'long' | 'short' | 'neutral'; state?: object; image?: Buffer; fileName?: string; mimeType?: string };
/** The multipart form the app sends to `POST /ideas`. */
export function ideaForm({ title, body = IDEA_BODY, symbol = 'BTCUSDT', direction = 'long', state = {}, image = pngImage(800, 450), fileName = 'chart.png', mimeType = 'image/png' }: IdeaInput) {
  const data = { symbol, interval: (state as { interval?: string }).interval ?? '4h', direction, title, body, chartState: chartState(symbol, state) };
  return { multipart: { data: JSON.stringify(data), image: { name: fileName, mimeType, buffer: image } } };
}
/** Publishes through the API (5 per hour and person, like everybody). */
export const publishIdea = (user: ApiUser, input: IdeaInput) => user.ok<{ id: number; title: string }>('POST', '/ideas', ideaForm(input));

type StoredIdea = { title: string; symbol?: string; minutesAgo?: number; direction?: 'LONG' | 'SHORT' | 'NEUTRAL'; status?: 'PUBLISHED' | 'HIDDEN' | 'REMOVED' | 'DELETED'; /** How many minutes ago each like was given. */ likes?: number[] };
/** Ideas straight into the test database: past dates, many rows, likes at known times. Returns their ids in the given order. */
export const storeIdeas = (author: string, ideas: StoredIdea[]): Promise<number[]> =>
  withDb(async (db) => {
    const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);
    const { id: authorId } = await db.user.findUniqueOrThrow({ where: { username: author } });
    const fans = Math.max(0, ...ideas.map((i) => i.likes?.length ?? 0));
    await db.user.createMany({ data: Array.from({ length: fans }, (_, i) => ({ email: `fan${i}@example.com`, username: `fan_${i}`, displayName: `Fan ${i}` })), skipDuplicates: true });
    const fanIds = (await db.user.findMany({ where: { username: { startsWith: 'fan_' } }, orderBy: { id: 'asc' }, select: { id: true } })).map((u) => u.id);
    const bytes = new Uint8Array(pngImage(800, 450));
    const ids: number[] = [];
    for (const { title, symbol = 'BTCUSDT', minutesAgo = 0, direction = 'LONG', status = 'PUBLISHED', likes = [] } of ideas) {
      const { id } = await db.idea.create({
        data: {
          authorId, title, symbol, direction, status, interval: '4h', body: IDEA_BODY, chartState: chartState(symbol), createdAt: ago(minutesAgo), likeCount: likes.length,
          contentHash: createHash('sha256').update(`${title}\n${IDEA_BODY}`).digest('hex'),
          image: { create: { mime: 'image/png', width: 800, height: 450, bytes, sha256: createHash('sha256').update(bytes).digest('hex') } },
          likes: { create: likes.map((minutes, i) => ({ userId: fanIds[i]!, createdAt: ago(minutes) })) },
        }, // prettier-ignore
      });
      ids.push(id);
    }
    return ids;
  });

/** Ids of the idea cards on screen, in order. */
export const ideaIds = (scope: Page | Locator): Promise<number[]> =>
  scope.locator('[data-testid^="idea-card-"]:has(> a)').evaluateAll((cards) => cards.map((c) => Number(c.getAttribute('data-testid')!.split('-').at(-1))));

/** A page with a session of its own (another visitor). Close its context at the end. */
export async function newVisitor(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ baseURL: BASE_URL, reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
  return context.newPage();
}

/** Opens the "⋯" menu of an item and picks an entry. */
export async function pickMenu(page: Page, item: string, entry: string): Promise<void> {
  await page.getByTestId(`menu-${item}`).click();
  await page.getByTestId(`menu-${item}-item-${entry}`).click();
}

/** The comment (or reply) with this text. */
export const commentOf = (scope: Page | Locator, text: string): Locator => {
  const page = 'page' in scope ? scope.page() : scope; // the locator inside `has` is looked up below each comment, not below `scope`
  return scope.locator('[data-testid^="comment-"][data-status]').filter({ has: page.locator('[data-testid="comment-body"]', { hasText: text }) });
};
export const idOf = async (item: Locator): Promise<number> => Number((await item.getAttribute('data-testid'))!.split('-').at(-1));
