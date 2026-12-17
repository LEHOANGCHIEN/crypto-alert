import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService as Prisma } from '../../src/prisma/prisma.service';

/** The settings of a production server, without any network: mocks where production allows them, the rest off. */
const PRODUCTION: Record<string, string> = {
  NODE_ENV: 'production',
  ENABLE_TEST_ENDPOINTS: 'false',
  COOKIE_SECURE: 'false', // production must not depend on it
  AUTH_GOOGLE_PROVIDER: 'off',
  EMAIL_PROVIDER: 'off',
  LLM_PROVIDER: 'off',
  NEWS_PROVIDER: 'rss',
  NEWS_FULLTEXT: 'off',
  JOBS_ENABLED: 'false',
};

describe('the app as production runs it (Phase 8 §4)', () => {
  const email = 'production-cookie@example.com';
  const before = Object.fromEntries(Object.keys(PRODUCTION).map((k) => [k, process.env[k]]));
  let app: INestApplication;
  let prisma: Prisma;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    Object.assign(process.env, PRODUCTION);
    const { createTestApp } = await import('../helpers/app'); // the environment is read when the app module is imported
    const { PrismaService } = await import('../../src/prisma/prisma.service');
    app = await createTestApp();
    prisma = app.get(PrismaService);
    await prisma.user.deleteMany({ where: { email } });
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email } });
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await app.close();
  });

  it('the refresh cookie is Secure, HttpOnly and SameSite=Lax', async () => {
    const res = await http().post('/api/v1/auth/register').send({ email, password: 'Passw0rd1', displayName: 'Production' }).expect(201);
    const cookie = (res.headers['set-cookie'] as unknown as string[]).join('\n');
    expect(cookie).toContain('; Secure');
    expect(cookie).toContain('; HttpOnly');
    expect(cookie).toContain('; SameSite=Lax');
  });

  it('asks browsers to use HTTPS only', async () => {
    const res = await http().get('/api/v1/health').expect(200);
    expect(res.headers['strict-transport-security']).toContain('max-age=');
    expect(res.headers['content-security-policy']).toContain('upgrade-insecure-requests');
  });

  it('has no test endpoint, and refuses to start with them enabled', async () => {
    for (const path of ['/test/reset', '/test/demo/enabled', '/test/demo/flag', '/test/demo/reset']) {
      const res = await http().post(`/api/v1${path}`).send({}).expect(404);
      expect(res.body).toEqual({ success: false, error: { code: 'NOT_FOUND' } });
    }
    const { validateEnv } = await import('../../src/config/env');
    expect(() => validateEnv({ ...process.env, ENABLE_TEST_ENDPOINTS: 'true' })).toThrow(/ENABLE_TEST_ENDPOINTS/);
  });
});
