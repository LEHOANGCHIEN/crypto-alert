import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { EMAIL_PROVIDER } from '../../src/modules/email/email-provider.interface';
import { EmailService } from '../../src/modules/email/email.service';
import { MockEmailProvider } from '../../src/modules/email/mock.provider';
import { createTestApp } from '../helpers/app';

describe('account email (mock provider, real test DB)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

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
});
