import { expect, request as playwrightRequest, type APIRequestContext, type APIResponse, type Page } from '@playwright/test';
import { PrismaClient } from '@prisma/client';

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
