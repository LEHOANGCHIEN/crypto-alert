import { INestApplication, Logger } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { GoogleAccountService } from '../../src/modules/auth/google-account.service';
import { OAUTH_COOKIE, signOAuthState } from '../../src/modules/auth/identity/state-cookie';
import { hashToken } from '../../src/modules/auth/refresh-token.service';
import { createTestApp } from '../helpers/app';

const DEMO = { email: 'demo@example.com', password: 'Demo@123456' };

describe('Google sign-in (mock provider, real test DB)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  const setCookies = (res: request.Response): string[] => (res.headers['set-cookie'] as unknown as string[] | undefined) ?? [];
  const cookieLine = (res: request.Response, name: string): string | undefined => setCookies(res).find((c) => c.startsWith(`${name}=`));
  const cookieValue = (res: request.Response, name: string): string => cookieLine(res, name)?.split(';')[0].split('=').slice(1).join('=') ?? '';
  const nextIdentity = (i: { sub: string; email: string; emailVerified: boolean; name?: string }) =>
    http().post('/api/v1/test/oauth/google/next-identity').send(i).expect(201);

  /** start → mock authorize page → the callback URL Google would send the browser to, plus the cookie header to send with it. */
  async function begin(query = '') {
    const start = await http().get(`/api/v1/auth/google/start${query}`).expect(302);
    const authorize = new URL(start.headers.location, 'http://app.test');
    const authorized = await http().get(authorize.pathname + authorize.search).expect(302);
    return { start, state: authorize.searchParams.get('state')!, callbackUrl: authorized.headers.location as string, cookie: `${OAUTH_COOKIE}=${cookieValue(start, OAUTH_COOKIE)}` };
  }
  const callback = (url: string, cookie?: string) => {
    const r = http().get(url);
    return (cookie ? r.set('Cookie', cookie) : r).expect(302);
  };
  /** Full happy path; returns the callback answer. */
  async function signIn(query = '') {
    const f = await begin(query);
    return { ...f, res: await callback(f.callbackUrl, f.cookie) };
  }
  const FAILED = '/login?error=GOOGLE_AUTH_FAILED';

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await http().post('/api/v1/test/reset').expect(201);
  });

  describe('GET /auth/providers and the mock switches', () => {
    it('is public and reports the mock provider as on after a reset', async () => {
      const res = await http().get('/api/v1/auth/providers').expect(200);
      expect(res.body).toEqual({ success: true, data: { google: true, email: true } });
    });

    it('enabled:false hides Google, enabled:true shows it again, reset restores on', async () => {
      await http().post('/api/v1/test/oauth/google/enabled').send({ enabled: false }).expect(201).expect({ success: true, data: { ok: true } });
      expect((await http().get('/api/v1/auth/providers').expect(200)).body.data).toEqual({ google: false, email: true });
      await http().post('/api/v1/test/oauth/google/enabled').send({ enabled: true }).expect(201);
      expect((await http().get('/api/v1/auth/providers').expect(200)).body.data).toEqual({ google: true, email: true });
      await http().post('/api/v1/test/oauth/google/enabled').send({ enabled: false }).expect(201);
      await http().post('/api/v1/test/reset').expect(201);
      expect((await http().get('/api/v1/auth/providers').expect(200)).body.data).toEqual({ google: true, email: true });
    });

    it('test endpoints validate their bodies strictly', async () => {
      const bad = await http().post('/api/v1/test/oauth/google/enabled').send({ enabled: 'yes', extra: 1 }).expect(400);
      expect(bad.body.error.code).toBe('VALIDATION_ERROR');
      const noEmail = await http().post('/api/v1/test/oauth/google/next-identity').send({ sub: 'x', emailVerified: true }).expect(400);
      expect(noEmail.body.error.details).toEqual([{ field: 'email', code: 'REQUIRED' }]);
      await http().post('/api/v1/test/oauth/google/next-identity').send({ sub: 'x', email: 'Mixed@Case.com', emailVerified: false }).expect(201).expect({ success: true, data: { ok: true } });
      await http().post('/api/v1/test/oauth/google/fail-next').expect(201);
      const noState = await http().get('/api/v1/test/oauth/google/authorize').expect(400);
      expect(noState.body.error.details).toEqual([{ field: 'state', code: 'REQUIRED' }]);
    });

    it('the mock authorize page redirects back to the callback with a one-time mock code and the same state', async () => {
      const res = await http().get('/api/v1/test/oauth/google/authorize').query({ state: 'abc 123&x=1' }).expect(302);
      expect(res.headers['cache-control']).toBe('no-store');
      const loc = new URL(res.headers.location, 'http://app.test');
      expect(loc.pathname).toBe('/api/v1/auth/google/callback');
      expect(loc.searchParams.get('state')).toBe('abc 123&x=1');
      expect(loc.searchParams.get('code')).toMatch(/^mock-[0-9a-f]{16}$/);
      expect([...loc.searchParams.keys()].sort()).toEqual(['code', 'state']);
    });
  });

  describe('GET /auth/google/start', () => {
    it('sets the signed oauth_google cookie with the documented attributes and redirects to the provider', async () => {
      const res = await http().get('/api/v1/auth/google/start').expect(302);
      expect(res.headers['cache-control']).toBe('no-store');
      const line = cookieLine(res, OAUTH_COOKIE)!;
      expect(line).toMatch(/HttpOnly/i);
      expect(line).toMatch(/SameSite=Lax/i);
      expect(line).toMatch(/Path=\/api\/v1\/auth\/google(;|$)/);
      expect(line).toMatch(/Max-Age=600/);
      expect(line).not.toMatch(/Secure/i); // COOKIE_SECURE=false in tests
      const [payload, sig] = cookieValue(res, OAUTH_COOKIE).split('.');
      const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      expect(Object.keys(decoded).sort()).toEqual(['codeVerifier', 'exp', 'nonce', 'returnTo', 'state']);
      expect(decoded.returnTo).toBe('/');
      expect(decoded.state).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(decoded.codeVerifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(decoded.nonce).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(sig).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(new URL(res.headers.location, 'http://app.test').searchParams.get('state')).toBe(decoded.state);
      expect(res.headers.location).not.toContain(decoded.codeVerifier); // the verifier never leaves the cookie
    });

    it('keeps a relative returnTo and replaces everything else with /', async () => {
      const returnToOf = async (q: string) => {
        await http().post('/api/v1/test/reset').expect(201); // each start counts toward the rate limit of 5 per minute
        const res = await http().get('/api/v1/auth/google/start').query(q === '' ? {} : { returnTo: q }).expect(302);
        return JSON.parse(Buffer.from(cookieValue(res, OAUTH_COOKIE).split('.')[0], 'base64url').toString('utf8')).returnTo as string;
      };
      expect(await returnToOf('/alerts?x=1')).toBe('/alerts?x=1');
      for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', 'alerts', '/\t/evil.example', `/${'a'.repeat(600)}`, '']) {
        expect(await returnToOf(bad)).toBe('/');
      }
      await http().post('/api/v1/test/reset').expect(201);
      const repeated = await http().get('/api/v1/auth/google/start?returnTo=/a&returnTo=/b').expect(302);
      expect(JSON.parse(Buffer.from(cookieValue(repeated, OAUTH_COOKIE).split('.')[0], 'base64url').toString('utf8')).returnTo).toBe('/');
    });

    it('provider off → 302 /login?error=GOOGLE_NOT_CONFIGURED and no cookie', async () => {
      await http().post('/api/v1/test/oauth/google/enabled').send({ enabled: false }).expect(201);
      const res = await http().get('/api/v1/auth/google/start').expect(302);
      expect(res.headers.location).toBe('/login?error=GOOGLE_NOT_CONFIGURED');
      expect(cookieLine(res, OAUTH_COOKIE)).toBeUndefined();
    });

    it('counts toward the login rate limit: the 6th hit is a redirect to /login?error=RATE_LIMITED (shared bucket with login)', async () => {
      for (let i = 0; i < 3; i++) await http().post('/api/v1/auth/login').send({ email: 'a@b.co', password: 'x' }).expect(401);
      for (let i = 0; i < 2; i++) expect((await http().get('/api/v1/auth/google/start').expect(302)).headers.location).toContain('/test/oauth/google/authorize');
      const limited = await http().get('/api/v1/auth/google/start').expect(302);
      expect(limited.headers.location).toBe('/login?error=RATE_LIMITED');
      expect(cookieLine(limited, OAUTH_COOKIE)).toBeUndefined();
      // the same bucket blocks password login too, and the reset clears it
      await http().post('/api/v1/auth/login').send({ email: 'a@b.co', password: 'x' }).expect(429);
      await http().post('/api/v1/test/reset').expect(201);
      expect((await http().get('/api/v1/auth/google/start').expect(302)).headers.location).toContain('/test/oauth/google/authorize');
    });
  });

  describe('GET /auth/google/callback — success paths', () => {
    it('creates a new account (no password, locale vi, displayName from Google), a session and redirects to returnTo', async () => {
      await nextIdentity({ sub: 'g-new', email: 'New.User@gmail.com', emailVerified: true, name: '  New User ' });
      const { res } = await signIn('?returnTo=%2Falerts');
      expect(res.headers.location).toBe('/alerts');
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.headers['referrer-policy']).toBe('no-referrer');
      // one-time cookie cleared with identical attributes
      const cleared = cookieLine(res, OAUTH_COOKIE)!;
      expect(cleared).toMatch(/^oauth_google=;/);
      expect(cleared).toMatch(/Path=\/api\/v1\/auth\/google/);
      expect(cleared).toMatch(/Expires=Thu, 01 Jan 1970/);
      // the normal refresh cookie
      const refresh = cookieLine(res, 'refresh_token')!;
      expect(refresh).toMatch(/HttpOnly/i);
      expect(refresh).toMatch(/SameSite=Lax/i);
      expect(refresh).toMatch(/Path=\/api\/v1\/auth(;|$)/);
      expect(res.headers.location).not.toMatch(/code|token|state/i);

      const user = await prisma.user.findUniqueOrThrow({ where: { email: 'new.user@gmail.com' }, include: { settings: true, identities: true } });
      expect(user.passwordHash).toBeNull();
      expect(user.displayName).toBe('New User');
      expect(user.role).toBe('user');
      expect(user.settings).toMatchObject({ locale: 'vi', theme: 'dark', timezone: 'Asia/Ho_Chi_Minh' });
      expect(user.identities).toHaveLength(1);
      expect(user.identities[0]).toMatchObject({ provider: 'GOOGLE', subject: 'g-new', email: 'new.user@gmail.com' });
      const stored = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(cookieValue(res, 'refresh_token')) } });
      expect(stored?.userId).toBe(user.id);
      expect(stored?.revokedAt).toBeNull();
    });

    it('the Google session restores like any session; rotation and the 10 s grace window are unchanged', async () => {
      const { res } = await signIn();
      const t1 = cookieValue(res, 'refresh_token');
      const r1 = await http().post('/api/v1/auth/refresh').set('Cookie', `refresh_token=${t1}`).expect(200);
      expect(Object.keys(r1.body.data).sort()).toEqual(['accessToken', 'expiresIn']);
      await http().get('/api/v1/users/me').set('Authorization', `Bearer ${r1.body.data.accessToken}`).expect(200);
      const t2 = cookieValue(r1, 'refresh_token');
      expect(t2).not.toBe(t1);
      // (a) rotated token again within 10 s → new tokens, t2 still valid
      await http().post('/api/v1/auth/refresh').set('Cookie', `refresh_token=${t1}`).expect(200);
      await http().post('/api/v1/auth/refresh').set('Cookie', `refresh_token=${t2}`).expect(200);
      // (b) after 10 s → reuse: every token of the user is revoked
      await prisma.refreshToken.updateMany({ where: { tokenHash: hashToken(t1) }, data: { revokedAt: new Date(Date.now() - 11_000) } });
      await http().post('/api/v1/auth/refresh').set('Cookie', `refresh_token=${t1}`).expect(401);
      expect(await prisma.refreshToken.count({ where: { revokedAt: null } })).toBe(0);
    });

    it('displayName falls back to the email local part, then to "User"', async () => {
      await nextIdentity({ sub: 'g-a', email: 'local.part@gmail.com', emailVerified: true, name: 'A' });
      await signIn();
      expect((await prisma.user.findUniqueOrThrow({ where: { email: 'local.part@gmail.com' } })).displayName).toBe('local.part');
      await http().post('/api/v1/test/reset').expect(201);
      await nextIdentity({ sub: 'g-b', email: 'x@gmail.com', emailVerified: true });
      await signIn();
      expect((await prisma.user.findUniqueOrThrow({ where: { email: 'x@gmail.com' } })).displayName).toBe('User');
    });

    it('verified email of an existing account links the identity (case-insensitive) without creating a user; a later login by sub alone opens it', async () => {
      const demo = await prisma.user.findUniqueOrThrow({ where: { email: DEMO.email } });
      const before = await prisma.user.count();
      await nextIdentity({ sub: 'g-demo', email: 'Demo@Example.com', emailVerified: true });
      const { res } = await signIn();
      expect(res.headers.location).toBe('/');
      expect(await prisma.user.count()).toBe(before);
      const row = await prisma.userIdentity.findUniqueOrThrow({ where: { provider_subject: { provider: 'GOOGLE', subject: 'g-demo' } } });
      expect(row).toMatchObject({ userId: demo.id, email: 'demo@example.com' });
      expect((await prisma.refreshToken.findUniqueOrThrow({ where: { tokenHash: hashToken(cookieValue(res, 'refresh_token')) } })).userId).toBe(demo.id);
      // same sub, a different (unknown) email → still the demo account; nothing new is written
      await nextIdentity({ sub: 'g-demo', email: 'other@gmail.com', emailVerified: true });
      const again = await signIn();
      expect((await prisma.refreshToken.findUniqueOrThrow({ where: { tokenHash: hashToken(cookieValue(again.res, 'refresh_token')) } })).userId).toBe(demo.id);
      expect(await prisma.user.count()).toBe(before);
      expect(await prisma.userIdentity.count()).toBe(1);
      expect(await prisma.user.count({ where: { email: 'other@gmail.com' } })).toBe(0);
    });

    it('Google login of an account the demo password never touched keeps the password working', async () => {
      await nextIdentity({ sub: 'g-demo', email: DEMO.email, emailVerified: true });
      await signIn();
      await http().post('/api/v1/auth/login').send(DEMO).expect(200);
    });
  });

  describe('pre-account-takeover mitigation (decision 7c2 §10)', () => {
    const passwordSession = async () => {
      const r = await http().post('/api/v1/auth/login').send(DEMO).expect(200);
      return cookieValue(r, 'refresh_token');
    };

    it('the first link to an account with a password revokes its earlier sessions; the new Google session works', async () => {
      const early = await passwordSession();
      const second = await passwordSession();
      await nextIdentity({ sub: 'g-demo', email: DEMO.email, emailVerified: true });
      const { res } = await signIn();
      await http().post('/api/v1/auth/refresh').set('Cookie', `refresh_token=${early}`).expect(401).expect((r) => expect(r.body.error.code).toBe('REFRESH_TOKEN_INVALID'));
      await http().post('/api/v1/auth/refresh').set('Cookie', `refresh_token=${second}`).expect(401);
      await http().post('/api/v1/auth/refresh').set('Cookie', `refresh_token=${cookieValue(res, 'refresh_token')}`).expect(200);
    });

    it('a later Google login of the already linked identity revokes nothing', async () => {
      await nextIdentity({ sub: 'g-demo', email: DEMO.email, emailVerified: true });
      await signIn(); // first link
      const later = await passwordSession(); // opened after the link
      const { res } = await signIn(); // the identity is already linked: next identity is the default one, so queue it again
      expect(res).toBeDefined();
      await nextIdentity({ sub: 'g-demo', email: DEMO.email, emailVerified: true });
      await signIn();
      await http().post('/api/v1/auth/refresh').set('Cookie', `refresh_token=${later}`).expect(200);
    });

    it('linking to an account without a password has nothing to revoke; a new account revokes nothing of others', async () => {
      await nextIdentity({ sub: 'g-new', email: 'someone@gmail.com', emailVerified: true });
      await signIn();
      const demoSession = await passwordSession();
      await nextIdentity({ sub: 'g-new-2', email: 'someone.else@gmail.com', emailVerified: true });
      await signIn();
      await http().post('/api/v1/auth/refresh').set('Cookie', `refresh_token=${demoSession}`).expect(200);
    });

    it('a failure after the revoke inside the transaction rolls the revoke back', async () => {
      const early = await passwordSession();
      const accounts = app.get(GoogleAccountService);
      await expect(accounts.resolve({ sub: 's'.repeat(300), email: DEMO.email, emailVerified: true, name: null })).rejects.toBeDefined();
      expect(await prisma.userIdentity.count()).toBe(0);
      await http().post('/api/v1/auth/refresh').set('Cookie', `refresh_token=${early}`).expect(200);
    });
  });

  describe('GET /auth/google/callback — refused', () => {
    const expectRefused = async (res: request.Response, usersBefore: number) => {
      expect(res.headers.location).toBe(FAILED);
      expect(cookieLine(res, 'refresh_token')).toBeUndefined();
      expect(cookieLine(res, OAUTH_COOKIE)).toMatch(/^oauth_google=;/); // cleared on every outcome
      expect(await prisma.user.count()).toBe(usersBefore);
      expect(await prisma.userIdentity.count()).toBe(0);
      expect(await prisma.refreshToken.count({ where: { user: { email: { not: DEMO.email } } } })).toBe(0);
    };

    it('wrong state', async () => {
      const users = await prisma.user.count();
      const f = await begin();
      const url = new URL(f.callbackUrl, 'http://app.test');
      url.searchParams.set('state', 'x'.repeat(43));
      await expectRefused(await callback(url.pathname + url.search, f.cookie), users);
      url.searchParams.delete('state');
      await expectRefused(await callback(url.pathname + url.search, f.cookie), users);
    });

    it('missing cookie, tampered signature, tampered payload, expired cookie', async () => {
      const users = await prisma.user.count();
      const f = await begin();
      await expectRefused(await callback(f.callbackUrl), users);
      const value = f.cookie.slice(OAUTH_COOKIE.length + 1);
      const [payload, sig] = value.split('.');
      await expectRefused(await callback(f.callbackUrl, `${OAUTH_COOKIE}=${payload}.${sig.slice(0, -1)}${sig.endsWith('A') ? 'B' : 'A'}`), users);
      const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url').toString()), returnTo: '/evil' })).toString('base64url');
      await expectRefused(await callback(f.callbackUrl, `${OAUTH_COOKIE}=${forged}.${sig}`), users);
      // correctly signed but already expired
      const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString());
      const expired = signOAuthState({ ...decoded, exp: Date.now() - 1 }, process.env.OAUTH_STATE_SECRET!);
      await expectRefused(await callback(f.callbackUrl, `${OAUTH_COOKIE}=${expired}`), users);
    });

    it('provider error, missing code, failed exchange (fail-next) and a replayed callback', async () => {
      const users = await prisma.user.count();
      const f = await begin();
      const url = new URL(f.callbackUrl, 'http://app.test');
      await expectRefused(await callback(`${url.pathname}?error=access_denied&state=${f.state}`, f.cookie), users);
      await expectRefused(await callback(`${url.pathname}?state=${f.state}`, f.cookie), users);
      await http().post('/api/v1/test/oauth/google/fail-next').expect(201);
      await expectRefused(await callback(f.callbackUrl, f.cookie), users);
      // the failed exchange consumed the one-time code: the same URL cannot be replayed
      await expectRefused(await callback(f.callbackUrl, f.cookie), users);
      // a successful callback cannot be replayed either
      const ok = await begin();
      await callback(ok.callbackUrl, ok.cookie);
      const replay = await callback(ok.callbackUrl, ok.cookie);
      expect(replay.headers.location).toBe(FAILED);
      expect(cookieLine(replay, 'refresh_token')).toBeUndefined();
    });

    it('a state from another browser session does not match', async () => {
      const users = await prisma.user.count();
      const a = await begin();
      const b = await begin();
      await expectRefused(await callback(a.callbackUrl, b.cookie), users);
    });

    it('unverified email → /login?error=GOOGLE_EMAIL_UNVERIFIED; nothing is created, linked or issued', async () => {
      const users = await prisma.user.count();
      for (const email of ['unknown@gmail.com', DEMO.email]) {
        await nextIdentity({ sub: `g-${email}`, email, emailVerified: false });
        const { res } = await signIn();
        expect(res.headers.location).toBe('/login?error=GOOGLE_EMAIL_UNVERIFIED');
        expect(cookieLine(res, 'refresh_token')).toBeUndefined();
        expect(cookieLine(res, OAUTH_COOKIE)).toMatch(/^oauth_google=;/);
        expect(await prisma.user.count()).toBe(users);
        expect(await prisma.userIdentity.count()).toBe(0);
      }
      // the demo account was not touched: its password sessions are still valid
      const r = await http().post('/api/v1/auth/login').send(DEMO).expect(200);
      await http().post('/api/v1/auth/refresh').set('Cookie', `refresh_token=${cookieValue(r, 'refresh_token')}`).expect(200);
    });

    it('an open callback with the provider switched off → GOOGLE_NOT_CONFIGURED', async () => {
      const f = await begin();
      await http().post('/api/v1/test/oauth/google/enabled').send({ enabled: false }).expect(201);
      const res = await callback(f.callbackUrl, f.cookie);
      expect(res.headers.location).toBe('/login?error=GOOGLE_NOT_CONFIGURED');
      expect(cookieLine(res, 'refresh_token')).toBeUndefined();
    });
  });

  describe('account resolution', () => {
    it('is one transaction: a failing identity insert leaves no user behind', async () => {
      const accounts = app.get(GoogleAccountService);
      const users = await prisma.user.count();
      await expect(accounts.resolve({ sub: 's'.repeat(300), email: 'fresh@gmail.com', emailVerified: true, name: 'Fresh' })).rejects.toBeDefined();
      expect(await prisma.user.count()).toBe(users);
      expect(await prisma.userSettings.count({ where: { user: { email: 'fresh@gmail.com' } } })).toBe(0);
      expect(await prisma.userIdentity.count()).toBe(0);
    });

    it('two simultaneous sign-ins of the same new person end with one user and one identity', async () => {
      const accounts = app.get(GoogleAccountService);
      const identity = { sub: 'g-race', email: 'race@gmail.com', emailVerified: true, name: 'Race Runner' };
      const [a, b] = await Promise.all([accounts.resolve(identity), accounts.resolve(identity)]);
      expect(a.userId).toBe(b.userId);
      expect(await prisma.user.count({ where: { email: 'race@gmail.com' } })).toBe(1);
      expect(await prisma.userIdentity.count({ where: { subject: 'g-race' } })).toBe(1);
    });
  });

  describe('logging', () => {
    it('no log call during a full sign-in, a failure or a rate-limited start contains the code, state, tokens or cookie', async () => {
      const spies = (['log', 'warn', 'error', 'debug', 'verbose', 'fatal'] as const).map((m) => jest.spyOn(Logger.prototype, m).mockImplementation(() => undefined));
      try {
        const ok = await begin();
        const okRes = await callback(ok.callbackUrl, ok.cookie);
        await http().post('/api/v1/test/oauth/google/fail-next').expect(201);
        const bad = await begin();
        await callback(bad.callbackUrl, bad.cookie);
        // an unexpected error (its message carries the one-time code) goes through the redirect filter, which logs the class name only
        const boom = await begin();
        const boomCode = new URL(boom.callbackUrl, 'http://app.test').searchParams.get('code')!;
        jest.spyOn(app.get(GoogleAccountService), 'resolve').mockRejectedValueOnce(new Error(`database said no ${boomCode}`));
        const boomRes = await callback(boom.callbackUrl, boom.cookie);
        expect(boomRes.headers.location).toBe(FAILED);
        const code = new URL(ok.callbackUrl, 'http://app.test').searchParams.get('code')!;
        const secrets = [code, boomCode, ok.state, bad.state, boom.state, ok.cookie.split('=')[1], cookieValue(okRes, 'refresh_token'), new URL(bad.callbackUrl, 'http://app.test').searchParams.get('code')!];
        const calls = spies.flatMap((s) => s.mock.calls);
        const logged = JSON.stringify(calls);
        for (const secret of secrets) expect(logged).not.toContain(secret);
        expect(calls.length).toBeGreaterThan(0); // the unexpected failure was logged ...
        expect(logged).toContain('sign-in failed (Error)'); // ... as the class name only
      } finally {
        spies.forEach((s) => s.mockRestore());
      }
    });
  });

  describe('accounts without a password', () => {
    const GOOGLE = { sub: 'g-only', email: 'only.google@gmail.com', emailVerified: true, name: 'Only Google' };
    const bearer = (r: request.Response) => ({ Authorization: `Bearer ${r.body.data.accessToken}` });
    /** Google sign-in, then the session restored the way the frontend does it. Returns the refresh token and the auth header. */
    async function googleSession(identity = GOOGLE) {
      await nextIdentity(identity);
      const { res } = await signIn();
      const refreshToken = cookieValue(res, 'refresh_token');
      const r = await http().post('/api/v1/auth/refresh').set('Cookie', `refresh_token=${refreshToken}`).expect(200);
      return { refreshToken: cookieValue(r, 'refresh_token'), auth: bearer(r) };
    }

    it('password login for a Google-only account is the same INVALID_CREDENTIALS as a wrong password or an unknown email', async () => {
      await googleSession();
      const googleOnly = await http().post('/api/v1/auth/login').send({ email: GOOGLE.email, password: 'Passw0rdX1' }).expect(401);
      const wrong = await http().post('/api/v1/auth/login').send({ email: DEMO.email, password: 'Passw0rdX1' }).expect(401);
      const unknown = await http().post('/api/v1/auth/login').send({ email: 'ghost@example.com', password: 'Passw0rdX1' }).expect(401);
      expect(googleOnly.body).toEqual({ success: false, error: { code: 'INVALID_CREDENTIALS' } });
      expect(googleOnly.text).toBe(wrong.text);
      expect(googleOnly.text).toBe(unknown.text);
      expect(Object.keys(googleOnly.headers).filter((h) => h === 'set-cookie')).toEqual([]);
    });

    it('UserMe has hasPassword and identities (GET /users/me, register, login, profile update)', async () => {
      const { auth } = await googleSession();
      const me = await http().get('/api/v1/users/me').set(auth).expect(200);
      expect(me.body.data).toMatchObject({ email: GOOGLE.email, displayName: 'Only Google', hasPassword: false, identities: ['google'] });
      const renamed = await http().patch('/api/v1/users/me').set(auth).send({ displayName: 'Renamed' }).expect(200);
      expect(renamed.body.data).toMatchObject({ hasPassword: false, identities: ['google'] });

      const login = await http().post('/api/v1/auth/login').send(DEMO).expect(200);
      expect(login.body.data.user).toMatchObject({ hasPassword: true, identities: [] });
      const reg = await http().post('/api/v1/auth/register').send({ email: 'reg@example.com', password: 'Passw0rdX1', displayName: 'Reg User' }).expect(201);
      expect(reg.body.data.user).toMatchObject({ hasPassword: true, identities: [] });
      // linking Google to the demo account adds the identity, the password stays
      await nextIdentity({ sub: 'g-demo', email: 'DEMO@example.com', emailVerified: true });
      const { res } = await signIn();
      const r = await http().post('/api/v1/auth/refresh').set('Cookie', `refresh_token=${cookieValue(res, 'refresh_token')}`).expect(200);
      const demoMe = await http().get('/api/v1/users/me').set(bearer(r)).expect(200);
      expect(demoMe.body.data).toMatchObject({ email: DEMO.email, hasPassword: true, identities: ['google'] });
    });

    it('change-password before a password exists → PASSWORD_NOT_SET (409)', async () => {
      const { refreshToken, auth } = await googleSession();
      const res = await http().post('/api/v1/auth/change-password').set(auth).set('Cookie', `refresh_token=${refreshToken}`).send({ currentPassword: 'Anything123', newPassword: 'NewPassw0rd' }).expect(409);
      expect(res.body).toEqual({ success: false, error: { code: 'PASSWORD_NOT_SET' } });
    });

    it('set-password: validation, 200 null, then email + password login works and PASSWORD_ALREADY_SET', async () => {
      const { refreshToken, auth } = await googleSession();
      const cookie = `refresh_token=${refreshToken}`;
      await http().post('/api/v1/auth/set-password').send({ newPassword: 'NewPassw0rd' }).expect(401).expect((r) => expect(r.body.error.code).toBe('UNAUTHENTICATED'));
      const weak = await http().post('/api/v1/auth/set-password').set(auth).set('Cookie', cookie).send({ newPassword: 'weakweak' }).expect(400);
      expect(weak.body.error.details).toEqual([{ field: 'newPassword', code: 'PASSWORD_WEAK' }]);
      const short = await http().post('/api/v1/auth/set-password').set(auth).set('Cookie', cookie).send({ newPassword: 'a1' }).expect(400);
      expect(short.body.error.details).toEqual([{ field: 'newPassword', code: 'TOO_SHORT', params: { min: 8 } }]);
      const extra = await http().post('/api/v1/auth/set-password').set(auth).set('Cookie', cookie).send({ newPassword: 'NewPassw0rd', currentPassword: 'x' }).expect(400);
      expect(extra.body.error.details).toEqual([{ field: 'currentPassword', code: 'UNKNOWN_FIELD' }]);
      expect((await prisma.user.findUniqueOrThrow({ where: { email: GOOGLE.email } })).passwordHash).toBeNull();

      const ok = await http().post('/api/v1/auth/set-password').set(auth).set('Cookie', cookie).send({ newPassword: 'NewPassw0rd' }).expect(200);
      expect(ok.body).toEqual({ success: true, data: null });
      expect((await prisma.user.findUniqueOrThrow({ where: { email: GOOGLE.email } })).passwordHash).toMatch(/^\$argon2id\$/);
      const again = await http().post('/api/v1/auth/set-password').set(auth).set('Cookie', cookie).send({ newPassword: 'Another1Pass' }).expect(409);
      expect(again.body).toEqual({ success: false, error: { code: 'PASSWORD_ALREADY_SET' } });
      expect((await http().get('/api/v1/users/me').set(auth).expect(200)).body.data.hasPassword).toBe(true);
      await http().post('/api/v1/auth/login').send({ email: GOOGLE.email, password: 'NewPassw0rd' }).expect(200);
      await http().post('/api/v1/auth/login').send({ email: GOOGLE.email, password: 'Another1Pass' }).expect(401);
      // from now on it is a normal account: change-password works
      await http().post('/api/v1/auth/change-password').set(auth).set('Cookie', cookie).send({ currentPassword: 'NewPassw0rd', newPassword: 'ChangedPassw0rd' }).expect(200);
    });

    it('set-password on an account that already has a password → PASSWORD_ALREADY_SET and nothing changes', async () => {
      const login = await http().post('/api/v1/auth/login').send(DEMO).expect(200);
      const res = await http().post('/api/v1/auth/set-password').set(bearer(login)).set('Cookie', `refresh_token=${cookieValue(login, 'refresh_token')}`).send({ newPassword: 'Hijack1Pass' }).expect(409);
      expect(res.body.error.code).toBe('PASSWORD_ALREADY_SET');
      await http().post('/api/v1/auth/login').send(DEMO).expect(200);
    });

    it('set-password revokes the other sessions and keeps the current one (like change-password)', async () => {
      const first = await googleSession();
      // a second browser signs in with the same Google identity
      await nextIdentity(GOOGLE);
      const second = await signIn();
      const otherToken = cookieValue(second.res, 'refresh_token');
      await http().post('/api/v1/auth/set-password').set(first.auth).set('Cookie', `refresh_token=${first.refreshToken}`).send({ newPassword: 'NewPassw0rd' }).expect(200);
      await http().post('/api/v1/auth/refresh').set('Cookie', `refresh_token=${otherToken}`).expect(401).expect((r) => expect(r.body.error.code).toBe('REFRESH_TOKEN_INVALID'));
      await http().post('/api/v1/auth/refresh').set('Cookie', `refresh_token=${first.refreshToken}`).expect(200);
    });

    it('two simultaneous set-password requests: exactly one wins', async () => {
      const { refreshToken, auth } = await googleSession();
      const send = (pw: string) => http().post('/api/v1/auth/set-password').set(auth).set('Cookie', `refresh_token=${refreshToken}`).send({ newPassword: pw });
      const [a, b] = await Promise.all([send('FirstPassw0rd'), send('SecondPassw0rd')]);
      expect([a.status, b.status].sort()).toEqual([200, 409]);
    });

    it('no response mentions a password hash (set-password, me, login, refresh)', async () => {
      const { refreshToken, auth } = await googleSession();
      const set = await http().post('/api/v1/auth/set-password').set(auth).set('Cookie', `refresh_token=${refreshToken}`).send({ newPassword: 'NewPassw0rd' }).expect(200);
      const me = await http().get('/api/v1/users/me').set(auth).expect(200);
      const login = await http().post('/api/v1/auth/login').send({ email: GOOGLE.email, password: 'NewPassw0rd' }).expect(200);
      for (const body of [set.body, me.body, login.body]) {
        const text = JSON.stringify(body).replace(/"hasPassword":(true|false)/g, '').toLowerCase();
        expect(text).not.toContain('password');
        expect(text).not.toContain('hash');
        expect(text).not.toContain('argon2');
      }
    });
  });
});
