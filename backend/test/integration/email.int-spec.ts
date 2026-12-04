import { INestApplication } from '@nestjs/common';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { EMAIL_PROVIDER } from '../../src/modules/email/email-provider.interface';
import { EmailTokenService, hashEmailToken } from '../../src/modules/email/email-token.service';
import { EmailService } from '../../src/modules/email/email.service';
import { MockEmailProvider } from '../../src/modules/email/mock.provider';
import { createTestApp } from '../helpers/app';

describe('account email (mock provider, real test DB)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  const mock = () => app.get<MockEmailProvider>(EMAIL_PROVIDER);
  const DEMO = { email: 'demo@example.com', password: 'Demo@123456' };
  const NEW_PW = 'NewPassw0rd9';
  const tokenOfLink = (link: string | null): string => new URL(link!).hash.replace('#token=', '');

  /** Waits (state, not time) until the mock outbox holds `n` messages: sends run after the response. */
  async function waitOutbox(n: number) {
    for (let i = 0; i < 150; i++) {
      const m = (await http().get('/api/v1/test/email/outbox').expect(200)).body.data.messages as { to: string; purpose: string; link: string | null; subject: string }[];
      if (m.length >= n) return m;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error(`outbox never reached ${n} messages`);
  }
  const forgot = (email: string) => http().post('/api/v1/auth/forgot-password').send({ email });
  const resetLimits = () => http().post('/api/v1/test/email/reset-limits').expect(201);
  async function register(email: string, extra: Record<string, unknown> = {}) {
    const res = await http().post('/api/v1/auth/register').send({ email, password: 'Passw0rdX1', displayName: 'Some User', ...extra }).expect(201);
    const cookie = (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('refresh_token='))!.split(';')[0];
    return { res, id: res.body.data.user.id as number, access: `Bearer ${res.body.data.accessToken}`, cookie };
  }
  /** A reset link for the demo account (outbox newest first). */
  async function demoResetToken(): Promise<string> {
    const before = (await http().get('/api/v1/test/email/outbox')).body.data.messages.length as number;
    await forgot(DEMO.email).expect(200);
    const m = await waitOutbox(before + 1);
    return tokenOfLink(m[0].link);
  }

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

  describe('providers, health and test switches', () => {
    it('GET /auth/providers reports email on after a reset; enabled:false hides it; reset restores it', async () => {
      expect((await http().get('/api/v1/auth/providers').expect(200)).body.data).toEqual({ google: true, email: true });
      await http().post('/api/v1/test/email/enabled').send({ enabled: false }).expect(201).expect({ success: true, data: { ok: true } });
      expect((await http().get('/api/v1/auth/providers').expect(200)).body.data).toEqual({ google: true, email: false });
      await http().post('/api/v1/test/reset').expect(201);
      expect((await http().get('/api/v1/auth/providers').expect(200)).body.data.email).toBe(true);
    });

    it('/health shows sources.email without touching the overall status', async () => {
      const res = await http().get('/api/v1/health').expect(200);
      expect(res.body.data.sources.email).toEqual({ provider: 'mock', status: 'ok', callsToday: 0, dailyBudget: 250, lastErrorCode: null, lastSuccessAt: null });
      expect(res.body.data.status).toBe('ok');
    });

    it('the demo account is seeded verified; the test endpoints validate their bodies', async () => {
      const demo = await prisma.user.findUniqueOrThrow({ where: { email: 'demo@example.com' } });
      expect(demo.emailVerifiedAt).not.toBeNull();
      const bad = await http().post('/api/v1/test/email/enabled').send({ enabled: 'yes' }).expect(400);
      expect(bad.body.error.code).toBe('VALIDATION_ERROR');
      await http().post('/api/v1/test/email/expire-tokens').send({}).expect(400);
      await http().post('/api/v1/test/email/expire-tokens').send({ email: 'nobody@example.com' }).expect(201).expect({ success: true, data: { ok: true } });
      expect((await http().get('/api/v1/test/email/outbox').expect(200)).body).toEqual({ success: true, data: { messages: [] } });
      await http().post('/api/v1/test/email/reset-limits').expect(201).expect({ success: true, data: { ok: true } });
    });
  });

  describe('daily budget guard', () => {
    it('reserve() counts up to EMAIL_DAILY_BUDGET, then refuses and /health says budget_exhausted', async () => {
      const email = app.get(EmailService);
      const day = new Date().toISOString().slice(0, 10);
      await prisma.$executeRaw`INSERT INTO source_call_counters (source, day, calls) VALUES ('email', ${day}::date, 249)`;
      expect(await email.reserve()).toBe(true); // 250th
      expect(await email.reserve()).toBe(false);
      expect(await email.reserve()).toBe(false);
      const h = (await http().get('/api/v1/health').expect(200)).body.data;
      expect(h.sources.email).toMatchObject({ status: 'budget_exhausted', callsToday: 250, dailyBudget: 250 });
      expect(h.status).toBe('ok');
      await http().post('/api/v1/test/reset').expect(201); // counters cleared, state reset
      expect((await http().get('/api/v1/health').expect(200)).body.data.sources.email).toMatchObject({ status: 'ok', callsToday: 0 });
    });

    it('a failing provider makes the status unavailable with the short code, the next success clears it', async () => {
      const email = app.get(EmailService);
      const provider = app.get<MockEmailProvider>(EMAIL_PROVIDER);
      provider.failNext();
      email.queue({ userId: 1, to: 'a@b.co', displayName: 'A', locale: 'en', purpose: 'VERIFY_EMAIL', token: 'T'.repeat(43) });
      await expectStatus('unavailable');
      expect((await http().get('/api/v1/health').expect(200)).body.data.sources.email.lastErrorCode).toBe('HTTP_503');
      email.queue({ userId: 1, to: 'a@b.co', displayName: 'A', locale: 'en', purpose: 'VERIFY_EMAIL', token: 'T'.repeat(43) });
      await expectStatus('ok');
    });

    async function expectStatus(status: string) {
      for (let i = 0; i < 100; i++) {
        const s = (await http().get('/api/v1/health').expect(200)).body.data.sources.email.status;
        if (s === status) return;
        await new Promise((r) => setTimeout(r, 20));
      }
      throw new Error(`email status never became ${status}`);
    }
  });

  describe('tokens and forgot / reset password', () => {
    it('the DB holds only the SHA-256 of a token, never the raw token', async () => {
      const raw = await demoResetToken();
      const rows = await prisma.emailToken.findMany();
      expect(rows).toHaveLength(1);
      expect(rows[0].tokenHash).toBe(hashEmailToken(raw));
      expect(rows[0].tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(rows[0].purpose).toBe('RESET_PASSWORD');
      expect(JSON.stringify(rows)).not.toContain(raw);
      const raws = await prisma.$queryRawUnsafe<unknown[]>('SELECT * FROM email_tokens');
      expect(JSON.stringify(raws)).not.toContain(raw);
      const msg = (await http().get('/api/v1/test/email/outbox')).body.data.messages[0];
      expect(msg.link).toBe(`http://app.test/reset-password#token=${raw}`);
      expect(raw).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(msg.subject).toBe('Đặt lại mật khẩu Crypto Alert'); // the demo account's locale is vi
    });

    it('forgot-password answers identically for an existing, a Google-only and an unknown address, and sends only for known ones', async () => {
      await prisma.user.create({ data: { email: 'google.only@example.com', passwordHash: null, username: 'google_only', displayName: 'Google Only', settings: { create: { locale: 'en' } } } });
      const known = await forgot('Demo@Example.com').expect(200);
      const unknown = await forgot('nobody@example.com').expect(200);
      const googleOnly = await forgot('google.only@example.com').expect(200);
      expect(known.text).toBe('{"success":true,"data":null}');
      expect(unknown.text).toBe(known.text);
      expect(googleOnly.text).toBe(known.text);
      const messages = await waitOutbox(2);
      expect(messages.map((m) => m.to).sort()).toEqual(['demo@example.com', 'google.only@example.com']);
      expect(await prisma.emailToken.count()).toBe(2);
      expect(messages.find((m) => m.to === 'google.only@example.com')!.subject).toBe('Reset your Crypto Alert password');
    });

    it('never waits for the provider: a slow send does not slow the answer', async () => {
      mock().setSendDelay(1500);
      const t0 = Date.now();
      await forgot(DEMO.email).expect(200);
      expect(Date.now() - t0).toBeLessThan(1000);
      expect((await http().get('/api/v1/test/email/outbox')).body.data.messages).toHaveLength(0); // still sending
      await waitOutbox(1);
    });

    it('a second request for the same address within 60 s: same answer, no second token, no second email', async () => {
      await forgot(DEMO.email).expect(200);
      const second = await forgot(DEMO.email).expect(200);
      expect(second.text).toBe('{"success":true,"data":null}');
      await forgot('nobody@example.com').expect(200);
      await register('other@example.com'); // a later email proves the earlier one was not queued twice
      await waitOutbox(2);
      expect(await prisma.emailToken.count({ where: { purpose: 'RESET_PASSWORD' } })).toBe(1);
      expect((await http().get('/api/v1/test/email/outbox')).body.data.messages).toHaveLength(2);
    });

    it('provider off → EMAIL_UNAVAILABLE for forgot-password; register still works and sends nothing', async () => {
      await http().post('/api/v1/test/email/enabled').send({ enabled: false }).expect(201);
      const res = await forgot(DEMO.email).expect(503);
      expect(res.body).toEqual({ success: false, error: { code: 'EMAIL_UNAVAILABLE' } });
      await register('quiet@example.com');
      await forgot('nobody@example.com').expect(503);
      expect(await prisma.emailToken.count()).toBe(0);
      expect((await http().get('/api/v1/test/email/outbox')).body.data.messages).toHaveLength(0);
    });

    it('reset-password: sets the password, revokes every session, verifies the email, does not log in; the link works once', async () => {
      const unverified = await register('reset.me@example.com');
      await prisma.user.update({ where: { id: unverified.id }, data: { passwordHash: null } }); // also covers a password-less account
      const raw = await (async () => {
        await forgot('reset.me@example.com').expect(200);
        const m = await waitOutbox(2); // [reset, verify-on-register]
        return tokenOfLink(m.find((x) => x.purpose === 'RESET_PASSWORD')!.link);
      })();
      const login = await http().post('/api/v1/auth/login').send(DEMO).expect(200);
      const demoSession = (login.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
      const res = await http().post('/api/v1/auth/reset-password').send({ token: raw, newPassword: NEW_PW }).expect(200);
      expect(res.text).toBe('{"success":true,"data":null}');
      expect(res.headers['set-cookie']).toBeUndefined(); // does not log in
      const user = await prisma.user.findUniqueOrThrow({ where: { id: unverified.id } });
      expect(user.passwordHash!.startsWith('$argon2id$')).toBe(true);
      expect(user.emailVerifiedAt).not.toBeNull();
      expect(await prisma.refreshToken.count({ where: { userId: unverified.id, revokedAt: null } })).toBe(0);
      await http().post('/api/v1/auth/refresh').set('Cookie', unverified.cookie).expect(401);
      await http().post('/api/v1/auth/login').send({ email: 'reset.me@example.com', password: NEW_PW }).expect(200);
      // the demo session of another user is untouched
      await http().post('/api/v1/auth/refresh').set('Cookie', demoSession).expect(200);
      // the link cannot be used again
      const again = await http().post('/api/v1/auth/reset-password').send({ token: raw, newPassword: 'Another1Pass' }).expect(400);
      expect(again.body).toEqual({ success: false, error: { code: 'EMAIL_TOKEN_INVALID' } });
      await http().post('/api/v1/auth/login').send({ email: 'reset.me@example.com', password: NEW_PW }).expect(200);
    });

    it('reset-password for the demo account revokes its sessions; old password stops working', async () => {
      const login = await http().post('/api/v1/auth/login').send(DEMO).expect(200);
      const session = (login.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
      const raw = await demoResetToken();
      await http().post('/api/v1/auth/reset-password').send({ token: raw, newPassword: NEW_PW }).expect(200);
      await http().post('/api/v1/auth/refresh').set('Cookie', session).expect(401);
      await http().post('/api/v1/auth/login').send(DEMO).expect(401);
      await http().post('/api/v1/auth/login').send({ email: DEMO.email, password: NEW_PW }).expect(200);
    });

    it('a weak new password is a VALIDATION_ERROR and the same link still works; malformed tokens are VALIDATION_ERROR', async () => {
      const raw = await demoResetToken();
      const weak = await http().post('/api/v1/auth/reset-password').send({ token: raw, newPassword: 'abcdefgh' }).expect(400);
      expect(weak.body.error).toEqual({ code: 'VALIDATION_ERROR', details: [{ field: 'newPassword', code: 'PASSWORD_WEAK' }] });
      const short = await http().post('/api/v1/auth/verify-email').send({ token: 'abc' }).expect(400);
      expect(short.body.error.details).toEqual([{ field: 'token', code: 'TOO_SHORT', params: { min: 43 } }]);
      const chars = await http().post('/api/v1/auth/verify-email').send({ token: '+'.repeat(43) }).expect(400);
      expect(chars.body.error.details).toEqual([{ field: 'token', code: 'INVALID_TYPE' }]);
      await http().post('/api/v1/auth/verify-email').send({}).expect(400);
      await resetLimits(); // the five requests above used up the email bucket
      await http().post('/api/v1/auth/reset-password').send({ token: raw, newPassword: NEW_PW }).expect(200);
    });

    it('an expired token is EMAIL_TOKEN_INVALID', async () => {
      const raw = await demoResetToken();
      await http().post('/api/v1/test/email/expire-tokens').send({ email: DEMO.email }).expect(201);
      const res = await http().post('/api/v1/auth/reset-password').send({ token: raw, newPassword: NEW_PW }).expect(400);
      expect(res.body.error.code).toBe('EMAIL_TOKEN_INVALID');
      await http().post('/api/v1/auth/login').send(DEMO).expect(200); // password unchanged
    });

    it('purpose mismatch: a verification token is no reset token (and stays usable for verifying)', async () => {
      const u = await register('mismatch@example.com');
      const verifyToken = tokenOfLink((await waitOutbox(1))[0].link);
      const res = await http().post('/api/v1/auth/reset-password').send({ token: verifyToken, newPassword: NEW_PW }).expect(400);
      expect(res.body.error.code).toBe('EMAIL_TOKEN_INVALID');
      await http().post('/api/v1/auth/verify-email').send({ token: verifyToken }).expect(200);
      expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).emailVerifiedAt).not.toBeNull();
      const resetToken = await demoResetToken();
      expect((await http().post('/api/v1/auth/verify-email').send({ token: resetToken }).expect(400)).body.error.code).toBe('EMAIL_TOKEN_INVALID');
    });

    it('newest only: a second reset request invalidates the first link', async () => {
      const first = await demoResetToken();
      await resetLimits(); // clears the 60 s window
      const second = await demoResetToken();
      expect(second).not.toBe(first);
      expect((await http().post('/api/v1/auth/reset-password').send({ token: first, newPassword: NEW_PW }).expect(400)).body.error.code).toBe('EMAIL_TOKEN_INVALID');
      await http().post('/api/v1/auth/reset-password').send({ token: second, newPassword: NEW_PW }).expect(200);
    });

    it('two parallel consumes of one token: exactly one succeeds', async () => {
      await register('race@example.com');
      const token = tokenOfLink((await waitOutbox(1))[0].link);
      const results = await Promise.all([1, 2, 3].map(() => http().post('/api/v1/auth/verify-email').send({ token })));
      expect(results.map((r) => r.status).sort()).toEqual([200, 400, 400]);
      expect(await prisma.emailToken.count({ where: { usedAt: { not: null } } })).toBe(1);
    });

    it('verify-email keeps an existing emailVerifiedAt', async () => {
      const demo = await prisma.user.findUniqueOrThrow({ where: { email: DEMO.email } });
      const raw = await app.get(EmailTokenService).issue(demo.id, 'VERIFY_EMAIL');
      await http().post('/api/v1/auth/verify-email').send({ token: raw }).expect(200);
      expect((await prisma.user.findUniqueOrThrow({ where: { id: demo.id } })).emailVerifiedAt!.getTime()).toBe(demo.emailVerifiedAt!.getTime());
    });

    it('rows expired more than 7 days ago are removed when the user gets a new token', async () => {
      const demo = await prisma.user.findUniqueOrThrow({ where: { email: DEMO.email } });
      await prisma.emailToken.create({ data: { userId: demo.id, purpose: 'VERIFY_EMAIL', tokenHash: 'a'.repeat(64), expiresAt: new Date(Date.now() - 8 * 86_400_000) } });
      await prisma.emailToken.create({ data: { userId: demo.id, purpose: 'VERIFY_EMAIL', tokenHash: 'b'.repeat(64), expiresAt: new Date(Date.now() - 2 * 86_400_000) } });
      await app.get(EmailTokenService).issue(demo.id, 'RESET_PASSWORD');
      const hashes = (await prisma.emailToken.findMany()).map((r) => r.tokenHash);
      expect(hashes).not.toContain('a'.repeat(64));
      expect(hashes).toContain('b'.repeat(64));
    });
  });

  describe('rate limits', () => {
    it('own bucket: the 6th request is RATE_LIMITED with Retry-After, password login still works, reset-limits clears it', async () => {
      for (let i = 0; i < 5; i++) await forgot(`nobody${i}@example.com`).expect(200);
      const limited = await forgot('nobody6@example.com').expect(429);
      expect(limited.body).toEqual({ success: false, error: { code: 'RATE_LIMITED' } });
      expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
      await http().post('/api/v1/auth/reset-password').send({ token: 'A'.repeat(43), newPassword: NEW_PW }).expect(429);
      await http().post('/api/v1/auth/login').send(DEMO).expect(200); // separate bucket
      await resetLimits();
      await forgot('nobody7@example.com').expect(200);
    });

    it('login attempts do not use up the email bucket', async () => {
      for (let i = 0; i < 4; i++) await http().post('/api/v1/auth/login').send({ email: 'a@b.co', password: 'x' }).expect(401);
      for (let i = 0; i < 5; i++) await forgot(`nobody${i}@example.com`).expect(200);
    });
  });

  describe('register sends the verification email', () => {
    it('after the commit; locale from the request; UserMe.emailVerified is false', async () => {
      const { res } = await register('fresh@example.com', { locale: 'en', displayName: 'Fresh <User>' });
      expect(res.body.data.user.emailVerified).toBe(false);
      const [m] = await waitOutbox(1);
      expect(m).toMatchObject({ to: 'fresh@example.com', purpose: 'VERIFY_EMAIL', subject: 'Verify your Crypto Alert email' });
      expect(m.link).toMatch(/^http:\/\/app\.test\/verify-email#token=[A-Za-z0-9_-]{43}$/);
      const full = (await http().get('/api/v1/test/email/outbox')).body.data.messages[0];
      expect(full.text).toContain('Fresh <User>');
      expect(await prisma.emailToken.count({ where: { purpose: 'VERIFY_EMAIL' } })).toBe(1);
    });

    it('a provider failure never fails the registration', async () => {
      mock().failNext();
      const { id } = await register('failing@example.com');
      expect((await prisma.user.findUniqueOrThrow({ where: { id } })).email).toBe('failing@example.com');
      await new Promise((r) => setTimeout(r, 100));
      expect((await http().get('/api/v1/test/email/outbox')).body.data.messages).toHaveLength(0);
      expect((await http().get('/api/v1/health')).body.data.sources.email.status).toBe('unavailable');
    });
  });

  describe('POST /auth/resend-verification', () => {
    it('needs a user', async () => {
      const res = await http().post('/api/v1/auth/resend-verification').expect(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    });

    it('verified account → EMAIL_ALREADY_VERIFIED', async () => {
      const login = await http().post('/api/v1/auth/login').send(DEMO).expect(200);
      const res = await http().post('/api/v1/auth/resend-verification').set('Authorization', `Bearer ${login.body.data.accessToken}`).expect(409);
      expect(res.body.error.code).toBe('EMAIL_ALREADY_VERIFIED');
    });

    it('unverified account: new email, earlier link invalid, a second press within 60 s → RATE_LIMITED + Retry-After', async () => {
      const u = await register('resend@example.com');
      const firstToken = tokenOfLink((await waitOutbox(1))[0].link);
      const ok = await http().post('/api/v1/auth/resend-verification').set('Authorization', u.access).expect(200); // register did not start the window
      expect(ok.text).toBe('{"success":true,"data":null}');
      const [newest] = await waitOutbox(2);
      expect(tokenOfLink(newest.link)).not.toBe(firstToken);
      const limited = await http().post('/api/v1/auth/resend-verification').set('Authorization', u.access).expect(429);
      expect(limited.body.error.code).toBe('RATE_LIMITED');
      expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
      expect((await http().post('/api/v1/auth/verify-email').send({ token: firstToken }).expect(400)).body.error.code).toBe('EMAIL_TOKEN_INVALID');
      await http().post('/api/v1/auth/verify-email').send({ token: tokenOfLink(newest.link) }).expect(200);
      const me = await http().get('/api/v1/users/me').set('Authorization', u.access).expect(200);
      expect(me.body.data.emailVerified).toBe(true);
    });

    it('provider off or daily budget reached → EMAIL_UNAVAILABLE', async () => {
      const u = await register('budget@example.com');
      await waitOutbox(1);
      await http().post('/api/v1/test/email/enabled').send({ enabled: false }).expect(201);
      expect((await http().post('/api/v1/auth/resend-verification').set('Authorization', u.access).expect(503)).body.error.code).toBe('EMAIL_UNAVAILABLE');
      await http().post('/api/v1/test/email/enabled').send({ enabled: true }).expect(201);
      const day = new Date().toISOString().slice(0, 10);
      await prisma.$executeRaw`UPDATE source_call_counters SET calls = 250 WHERE source = 'email' AND day = ${day}::date`;
      expect((await http().post('/api/v1/auth/resend-verification').set('Authorization', u.access).expect(503)).body.error.code).toBe('EMAIL_UNAVAILABLE');
    });

    it('budget guard: at the limit register still works but nothing is sent', async () => {
      const day = new Date().toISOString().slice(0, 10);
      await prisma.$executeRaw`INSERT INTO source_call_counters (source, day, calls) VALUES ('email', ${day}::date, 250)`;
      await register('nobudget@example.com');
      await forgot(DEMO.email).expect(200); // silent for this endpoint
      await new Promise((r) => setTimeout(r, 150));
      expect((await http().get('/api/v1/test/email/outbox')).body.data.messages).toHaveLength(0);
      expect((await http().get('/api/v1/health')).body.data.sources.email.status).toBe('budget_exhausted');
    });
  });

  describe('responses never carry a token, hash or password hash', () => {
    it('the four endpoints answer `null` data only', async () => {
      const u = await register('plain@example.com');
      const [m] = await waitOutbox(1);
      const raw = tokenOfLink(m.link);
      const bodies = [
        (await forgot(DEMO.email).expect(200)).text,
        (await http().post('/api/v1/auth/resend-verification').set('Authorization', u.access).expect(200)).text,
        (await http().post('/api/v1/auth/verify-email').send({ token: tokenOfLink((await waitOutbox(2))[0].link) }).expect(200)).text,
        (await http().post('/api/v1/auth/reset-password').send({ token: 'A'.repeat(43), newPassword: NEW_PW }).expect(400)).text,
      ];
      for (const b of bodies) {
        expect(b).not.toContain(raw);
        expect(b).not.toMatch(/hash/i);
      }
      expect(bodies.slice(0, 3)).toEqual(Array(3).fill('{"success":true,"data":null}'));
      expect(bodies[3]).toBe('{"success":false,"error":{"code":"EMAIL_TOKEN_INVALID"}}');
    });
  });

  describe('migration backfill', () => {
    it('the migration marks accounts with a Google identity as verified and leaves the others', async () => {
      const dir = readdirSync(join(__dirname, '../../prisma/migrations')).find((d) => d.endsWith('_phase7c3_email'))!;
      const sql = readFileSync(join(__dirname, '../../prisma/migrations', dir, 'migration.sql'), 'utf8');
      const from = sql.indexOf('UPDATE "users"');
      const update = sql.slice(from, sql.indexOf(';', from));
      expect(update).toBeDefined();
      const g = await prisma.user.create({ data: { email: 'g@example.com', passwordHash: null, username: 'g_user', displayName: 'G User' } });
      await prisma.userIdentity.create({ data: { userId: g.id, provider: 'GOOGLE', subject: 'g-backfill', email: 'g@example.com' } });
      const p = await prisma.user.create({ data: { email: 'p@example.com', passwordHash: 'x', username: 'p_user', displayName: 'P User' } });
      await prisma.user.update({ where: { email: DEMO.email }, data: { emailVerifiedAt: null } });
      await prisma.$executeRawUnsafe(update);
      expect((await prisma.user.findUniqueOrThrow({ where: { id: g.id } })).emailVerifiedAt).not.toBeNull();
      expect((await prisma.user.findUniqueOrThrow({ where: { id: p.id } })).emailVerifiedAt).toBeNull();
      expect((await prisma.user.findUniqueOrThrow({ where: { email: DEMO.email } })).emailVerifiedAt).toBeNull();
    });
  });

  describe('Google linking rules (decision 7c3 §5)', () => {
    const nextIdentity = (i: { sub: string; email: string; emailVerified: boolean; name?: string }) => http().post('/api/v1/test/oauth/google/next-identity').send(i).expect(201);
    async function googleSignIn() {
      const start = await http().get('/api/v1/auth/google/start').expect(302);
      const authorize = new URL(start.headers.location, 'http://app.test');
      const authorized = await http().get(authorize.pathname + authorize.search).expect(302);
      const cookie = (start.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('oauth_google='))!.split(';')[0];
      return http().get(authorized.headers.location).set('Cookie', cookie).expect(302);
    }

    it('an UNVERIFIED account with a password: password cleared, sessions revoked, verified, Google session works', async () => {
      const victim = await register('victim@gmail.com');
      await nextIdentity({ sub: 'g-victim', email: 'Victim@gmail.com', emailVerified: true });
      const res = await googleSignIn();
      expect(res.headers.location).toBe('/');
      const user = await prisma.user.findUniqueOrThrow({ where: { id: victim.id }, include: { identities: true } });
      expect(user.passwordHash).toBeNull();
      expect(user.emailVerifiedAt).not.toBeNull();
      expect(user.identities.map((i) => i.provider)).toEqual(['GOOGLE']);
      expect(await prisma.refreshToken.count({ where: { userId: victim.id, revokedAt: null } })).toBe(1); // only the new Google session
      await http().post('/api/v1/auth/refresh').set('Cookie', victim.cookie).expect(401);
      await http().post('/api/v1/auth/login').send({ email: 'victim@gmail.com', password: 'Passw0rdX1' }).expect(401);
      const google = (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('refresh_token='))!.split(';')[0];
      const refreshed = await http().post('/api/v1/auth/refresh').set('Cookie', google).expect(200);
      const me = await http().get('/api/v1/users/me').set('Authorization', `Bearer ${refreshed.body.data.accessToken}`).expect(200);
      expect(me.body.data).toMatchObject({ hasPassword: false, emailVerified: true, identities: ['google'] });
    });

    it('a VERIFIED account keeps its password (the demo account)', async () => {
      await nextIdentity({ sub: 'g-demo', email: DEMO.email, emailVerified: true });
      await googleSignIn();
      const demo = await prisma.user.findUniqueOrThrow({ where: { email: DEMO.email } });
      expect(demo.passwordHash).not.toBeNull();
      await http().post('/api/v1/auth/login').send(DEMO).expect(200);
    });

    it('a verified (by link) registered account keeps its password too', async () => {
      const u = await register('verified.later@gmail.com');
      await prisma.user.update({ where: { id: u.id }, data: { emailVerifiedAt: new Date() } });
      await nextIdentity({ sub: 'g-vl', email: 'verified.later@gmail.com', emailVerified: true });
      await googleSignIn();
      await http().post('/api/v1/auth/login').send({ email: 'verified.later@gmail.com', password: 'Passw0rdX1' }).expect(200);
    });

    it('a brand-new Google user is verified; an already linked identity touches nothing', async () => {
      await nextIdentity({ sub: 'g-new', email: 'brand.new@gmail.com', emailVerified: true, name: 'Brand New' });
      await googleSignIn();
      const user = await prisma.user.findUniqueOrThrow({ where: { email: 'brand.new@gmail.com' } });
      expect(user.emailVerifiedAt).not.toBeNull();
      const before = user.emailVerifiedAt!.getTime();
      await nextIdentity({ sub: 'g-new', email: 'brand.new@gmail.com', emailVerified: true });
      await googleSignIn();
      expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).emailVerifiedAt!.getTime()).toBe(before);
    });

    it('rollback: when the identity insert fails the unverified account keeps its password, sessions and unverified state', async () => {
      const victim = await register('rollback@gmail.com');
      await nextIdentity({ sub: 'g-rb', email: 'rollback@gmail.com', emailVerified: true });
      await prisma.$executeRawUnsafe(`ALTER TABLE user_identities ADD CONSTRAINT tmp_block CHECK (subject <> 'g-rb')`); // makes the insert fail
      try {
        const start = await http().get('/api/v1/auth/google/start').expect(302);
        const authorize = new URL(start.headers.location, 'http://app.test');
        const authorized = await http().get(authorize.pathname + authorize.search).expect(302);
        const cookie = (start.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('oauth_google='))!.split(';')[0];
        const failed = await http().get(authorized.headers.location).set('Cookie', cookie).expect(302);
        expect(failed.headers.location).toMatch(/^\/login\?error=/);
        expect((failed.headers['set-cookie'] as unknown as string[] | undefined)?.some((c) => c.startsWith('refresh_token=')) ?? false).toBe(false);
      } finally {
        await prisma.$executeRawUnsafe('ALTER TABLE user_identities DROP CONSTRAINT tmp_block');
      }
      const user = await prisma.user.findUniqueOrThrow({ where: { id: victim.id } });
      expect(user.passwordHash).not.toBeNull();
      expect(user.emailVerifiedAt).toBeNull();
      expect(await prisma.refreshToken.count({ where: { userId: victim.id, revokedAt: null } })).toBe(1);
      await http().post('/api/v1/auth/refresh').set('Cookie', victim.cookie).expect(200);
    });
  });
});
