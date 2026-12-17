import { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DemoService, readablePrice } from '../../src/modules/demo/demo.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createTestApp } from '../helpers/app';
import { addUser } from '../helpers/community';

const DEMO = { email: 'demo@example.com', password: 'Demo@123456' };

/** Every write the demo account may use (API.md §3.1.3). */
const ALLOWED = [
  'DELETE /alerts/:id',
  'DELETE /assistant/conversations/:id',
  'DELETE /watchlist/:symbol',
  'PATCH /users/me/settings',
  'POST /alerts',
  'POST /assistant/messages',
  'POST /assistant/messages/:id/confirm-alert',
  'POST /assistant/messages/:id/dismiss',
  'POST /news/:id/translate',
  'POST /notifications/:id/read',
  'POST /notifications/read-all',
  'POST /screener/parse',
  'PUT /watchlist/:symbol',
];
/** Every write of a logged-in user that the demo account is refused. */
const REFUSED = [
  'DELETE /comments/:id',
  'DELETE /ideas/:id',
  'DELETE /ideas/:id/like',
  'DELETE /minds/:id',
  'DELETE /minds/:id/like',
  'DELETE /symbols/:symbol/vote',
  'DELETE /users/:username/follow',
  'PATCH /comments/:id',
  'PATCH /ideas/:id',
  'PATCH /minds/:id',
  'PATCH /users/me',
  'POST /auth/change-password',
  'POST /auth/resend-verification',
  'POST /auth/set-password',
  'POST /ideas',
  'POST /ideas/:id/comments',
  'POST /minds',
  'POST /minds/:id/comments',
  'POST /reports',
  'PUT /ideas/:id/like',
  'PUT /minds/:id/like',
  'PUT /symbols/:symbol/vote',
  'PUT /users/:username/follow',
];
/** Admin routes: the admin guard refuses the demo account (role `user`) before the demo rule is reached. */
const ADMIN = ['POST /admin/moderation/:targetType/:id'];
/** Writes without a session: no account data of the demo can be changed through them (reset and Google linking are checked below). */
const SESSIONLESS = [
  'POST /auth/demo',
  'POST /auth/forgot-password',
  'POST /auth/login',
  'POST /auth/logout',
  'POST /auth/refresh',
  'POST /auth/register',
  'POST /auth/reset-password',
  'POST /auth/verify-email',
];

type Method = 'post' | 'put' | 'patch' | 'delete';

describe('demo account (Phase 8, real test DB, mock providers)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  const test = (path: string, body: object = {}) => http().post(`/api/v1/test/${path}`).send(body).expect(201);
  const enable = () => test('demo/enabled', { enabled: true });

  /** A signed-in demo session through the button's endpoint. */
  async function demoSession() {
    await enable();
    const res = await http().post('/api/v1/auth/demo').expect(200);
    const cookie = (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('refresh_token='))!.split(';')[0]!;
    return { res, cookie, auth: { Authorization: `Bearer ${res.body.data.accessToken as string}` }, id: res.body.data.user.id as number };
  }

  const rowsOf = async (userId: number) => ({
    user: await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { displayName: true, username: true, bio: true, passwordHash: true, isDemo: true } }),
    settings: await prisma.userSettings.findUnique({ where: { userId } }),
    watchlist: await prisma.watchlistItem.findMany({ where: { userId }, orderBy: { createdAt: 'asc' }, select: { symbol: true } }),
    alerts: await prisma.alert.findMany({ where: { userId }, orderBy: { symbol: 'asc' }, select: { symbol: true, condition: true, status: true, targetPrice: true } }),
    notifications: await prisma.notification.findMany({ where: { userId }, select: { readAt: true, payload: true } }),
    conversations: await prisma.assistantConversation.count({ where: { userId } }),
  });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await test('reset');
  });
  afterAll(async () => {
    await app.close();
  });

  it('off by default: not offered, the button endpoint is NOT_FOUND, the seeded demo user is a normal account', async () => {
    expect((await http().get('/api/v1/auth/demo').expect(200)).body.data).toEqual({ enabled: false });
    expect((await http().post('/api/v1/auth/demo').expect(404)).body.error.code).toBe('NOT_FOUND');
    const res = await http().post('/api/v1/auth/login').send(DEMO).expect(200);
    expect(res.body.data.user.isDemo).toBe(false);
    await http().patch('/api/v1/users/me').set('Authorization', `Bearer ${res.body.data.accessToken}`).send({ displayName: 'Still Free' }).expect(200);
    app.get(DemoService).daily(); // the daily job does nothing while off
    expect((await prisma.user.findUniqueOrThrow({ where: { email: DEMO.email } })).isDemo).toBe(false);
  });

  it('on: signs in without a password with the same cookie as a login, as a demo user', async () => {
    const demo = await demoSession();
    expect((await http().get('/api/v1/auth/demo').expect(200)).body.data).toEqual({ enabled: true });
    expect(demo.res.body.data.user).toMatchObject({ email: DEMO.email, displayName: 'Demo', isDemo: true, emailVerified: true, hasPassword: true });
    expect((await http().get('/api/v1/users/me').set(demo.auth).expect(200)).body.data.isDemo).toBe(true);
    await http().post('/api/v1/auth/refresh').set('Cookie', demo.cookie).expect(200);
    await http().post('/api/v1/auth/login').send(DEMO).expect(200); // the password still works too
  });

  it('the reset restores the demo data and leaves every other account as it was', async () => {
    const other = await addUser(app, 'Other');
    await http().put('/api/v1/watchlist/BNBUSDT').set(other.auth).expect(200);
    await http().post('/api/v1/alerts').set(other.auth).send({ symbol: 'BTCUSDT', condition: 'ABOVE', targetPrice: 999999 }).expect(201);
    const demo = await demoSession();
    const restored = await rowsOf(demo.id);
    const otherBefore = await rowsOf(other.id);

    expect(restored.user).toMatchObject({ displayName: 'Demo', username: 'demo', bio: null, isDemo: true });
    expect(restored.settings).toMatchObject({ locale: 'vi', theme: 'dark', timezone: 'Asia/Ho_Chi_Minh' });
    expect(restored.watchlist.map((w) => w.symbol)).toEqual(['BTCUSDT', 'ETHUSDT', 'SOLUSDT']);
    expect(restored.alerts.map((a) => [a.symbol, a.condition, a.status])).toEqual([
      ['BTCUSDT', 'ABOVE', 'ACTIVE'],
      ['ETHUSDT', 'BELOW', 'ACTIVE'],
      ['SOLUSDT', 'ABOVE', 'TRIGGERED'],
    ]);
    const tickers = (await http().get('/api/v1/market/tickers').expect(200)).body.data as { symbol: string; lastPrice: number }[];
    const price = (s: string) => tickers.find((t) => t.symbol === s)!.lastPrice;
    expect(Number(restored.alerts[0]!.targetPrice)).toBeGreaterThanOrEqual(price('BTCUSDT') * 2);
    expect(Number(restored.alerts[1]!.targetPrice)).toBeLessThanOrEqual(price('ETHUSDT') * 0.5);
    expect(restored.notifications).toHaveLength(1);
    expect(restored.notifications[0]!.readAt).toBeNull();
    // AC-OPS-02: a triggered demo alert is never triggered before it was created
    const triggered = await prisma.alert.findMany({ where: { userId: demo.id, triggeredAt: { not: null } }, include: { notifications: true } });
    expect(triggered).toHaveLength(1);
    for (const a of triggered) {
      expect(a.createdAt.getTime()).toBeLessThan(a.triggeredAt!.getTime());
      expect(a.notifications.map((n) => n.createdAt.getTime())).toEqual([a.triggeredAt!.getTime()]);
    }

    await http().delete('/api/v1/watchlist/ETHUSDT').set(demo.auth).expect(200);
    await http().post('/api/v1/alerts').set(demo.auth).send({ symbol: 'SOLUSDT', condition: 'ABOVE', targetPrice: 999999 }).expect(201);
    await http().post('/api/v1/notifications/read-all').set(demo.auth).expect(200);
    await http().patch('/api/v1/users/me/settings').set(demo.auth).send({ theme: 'light', locale: 'en' }).expect(200);
    await prisma.assistantConversation.create({ data: { userId: demo.id, title: 'x' } });

    await test('demo/reset');
    const again = await rowsOf(demo.id);
    expect(again.watchlist).toEqual(restored.watchlist);
    expect(again.alerts).toEqual(restored.alerts);
    expect(again.settings).toMatchObject({ theme: 'dark', locale: 'vi' });
    expect(again.notifications).toHaveLength(1);
    expect(again.notifications[0]!.readAt).toBeNull();
    expect(again.conversations).toBe(0);
    expect(await rowsOf(other.id)).toEqual(otherBefore);
    await http().post('/api/v1/auth/refresh').set('Cookie', demo.cookie).expect(200); // visitors stay signed in
  });

  it('readable prices: two significant digits, rounded away from the live price', () => {
    expect(readablePrice(122468, Math.ceil)).toBe(130000);
    expect(readablePrice(1728.4, Math.floor)).toBe(1700);
    expect(readablePrice(142.5, Math.floor)).toBe(140);
    expect(readablePrice(0.0834, Math.ceil)).toBe(0.084);
  });

  it('every write route of the API is classified, and the demo account is refused all but the allow list; nothing is stored', async () => {
    const router = (app as NestExpressApplication).getHttpAdapter().getInstance().router as { stack: { route?: { path: string; methods: Record<string, boolean> } }[] };
    const routes = router.stack
      .flatMap((l) => (l.route ? Object.keys(l.route.methods).map((m) => `${m.toUpperCase()} ${l.route!.path.replace('/api/v1', '')}`) : []))
      .filter((r) => !r.startsWith('GET ') && !r.includes(' /test/'));
    expect([...routes].sort()).toEqual([...ALLOWED, ...REFUSED, ...ADMIN, ...SESSIONLESS].sort());

    const demo = await demoSession();
    const stored = async () => [
      await prisma.idea.count(), await prisma.mind.count(), await prisma.comment.count(), await prisma.like.count(), await prisma.follow.count(), await prisma.communityVote.count(), await prisma.report.count(),
      await prisma.user.findUniqueOrThrow({ where: { id: demo.id }, select: { displayName: true, username: true, bio: true, passwordHash: true, emailVerifiedAt: true } }),
    ];
    const before = await stored();
    const call = (route: string) => {
      const [method, path] = route.split(' ') as [string, string];
      const url = path.replace(':targetType', 'idea').replace(':id', '999999').replace(':symbol', 'BTCUSDT').replace(':username', 'someone');
      return http()[method.toLowerCase() as Method](`/api/v1${url}`).set(demo.auth).send({});
    };
    for (const route of REFUSED) {
      const res = await call(route);
      expect([route, res.status, res.body.error?.code]).toEqual([route, 403, 'DEMO_READ_ONLY']);
    }
    for (const route of ADMIN) expect((await call(route)).body.error.code).toBe('FORBIDDEN');
    expect(await stored()).toEqual(before);
    for (const route of ALLOWED) expect([route, (await call(route)).body.error?.code]).not.toEqual([route, 'DEMO_READ_ONLY']);
  });

  it('without a session: no reset email, a reset token is refused and kept, and no Google account can be linked', async () => {
    /** Waits (state, not time) until the mock outbox holds `n` messages, newest first: sends run after the response. */
    const messages = async (n: number) => {
      for (;;) {
        const list = (await http().get('/api/v1/test/email/outbox').expect(200)).body.data.messages as { link: string | null }[];
        if (list.length >= n) return list;
        await new Promise((r) => setImmediate(r));
      }
    };

    // A link asked for while the account was still a normal one.
    await http().post('/api/v1/auth/forgot-password').send({ email: DEMO.email }).expect(200);
    const sent = await messages(1);
    const token = new URL(sent[0]!.link!).hash.replace('#token=', '');
    const demo = await demoSession();
    await test('email/reset-limits');

    const forgot = await http().post('/api/v1/auth/forgot-password').send({ email: DEMO.email }).expect(200);
    expect(forgot.body).toEqual({ success: true, data: null });
    expect(await prisma.emailToken.count({ where: { userId: demo.id } })).toBe(0); // the reset dropped the old one, none is issued

    await prisma.emailToken.deleteMany({ where: { userId: demo.id } });
    await test('demo/flag', { email: DEMO.email, isDemo: false });
    await test('email/reset-limits');
    await http().post('/api/v1/auth/forgot-password').send({ email: DEMO.email }).expect(200);
    const later = await messages(sent.length + 1);
    const fresh = new URL(later[0]!.link!).hash.replace('#token=', '');
    expect(fresh).not.toBe(token);
    await test('demo/flag', { email: DEMO.email, isDemo: true });
    const refused = await http().post('/api/v1/auth/reset-password').send({ token: fresh, newPassword: 'NewPassw0rd9' }).expect(403);
    expect(refused.body.error.code).toBe('DEMO_READ_ONLY');
    await http().post('/api/v1/auth/login').send(DEMO).expect(200);
    expect(await prisma.emailToken.count({ where: { userId: demo.id, usedAt: null } })).toBe(1); // not consumed

    await test('oauth/google/next-identity', { sub: 'g-demo', email: DEMO.email, emailVerified: true });
    const start = await http().get('/api/v1/auth/google/start').expect(302);
    const authorize = new URL(start.headers.location, 'http://app.test');
    const authorized = await http().get(authorize.pathname + authorize.search).expect(302);
    const cookie = (start.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
    const sessions = await prisma.refreshToken.count({ where: { userId: demo.id, revokedAt: null } });
    const callback = await http().get(authorized.headers.location).set('Cookie', cookie).expect(302);
    expect(callback.headers.location).toBe('/login?error=DEMO_READ_ONLY');
    expect(await prisma.userIdentity.count()).toBe(0);
    expect(await prisma.refreshToken.count({ where: { userId: demo.id, revokedAt: null } })).toBe(sessions);
  });

  it('5 assistant messages a day; deleting a conversation gives nothing back; a failure costs nothing; others keep 30', async () => {
    const demo = await demoSession();
    const status = async (auth: { Authorization: string }) => (await http().get('/api/v1/assistant/status').set(auth).expect(200)).body.data.remainingToday as number;
    const send = () => http().post('/api/v1/assistant/messages').set(demo.auth).send({ text: 'Giá BTC bao nhiêu?', locale: 'vi' });
    expect(await status(demo.auth)).toBe(5);
    await test('ai/fail-next', { task: 'assistant', count: 1, mode: 'error' });
    await send().expect(503);
    expect(await status(demo.auth)).toBe(5);
    let conversationId = 0;
    for (let i = 0; i < 5; i++) conversationId = (await send().expect(201)).body.data.conversation.id as number;
    await http().delete(`/api/v1/assistant/conversations/${conversationId}`).set(demo.auth).expect(200);
    expect(await status(demo.auth)).toBe(0);
    const refused = await send().expect(429);
    expect(refused.body.error.code).toBe('RATE_LIMITED');
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
    expect(await status((await addUser(app, 'Normal')).auth)).toBe(30);
  });

  it('5 screener descriptions a day, cached answers included; a failure costs nothing; others are not counted', async () => {
    const demo = await demoSession();
    const parse = (auth: { Authorization: string }) => http().post('/api/v1/screener/parse').set(auth).send({ text: 'rsi dưới 30', locale: 'vi' });
    await test('ai/fail-next', { task: 'screener-nl', count: 1, mode: 'error' });
    await parse(demo.auth).expect(503);
    for (let i = 0; i < 5; i++) await parse(demo.auth).expect(200);
    expect((await parse(demo.auth).expect(429)).body.error.code).toBe('RATE_LIMITED');
    const normal = await addUser(app, 'Normal');
    for (let i = 0; i < 6; i++) await parse(normal.auth).expect(200);
  });
});
