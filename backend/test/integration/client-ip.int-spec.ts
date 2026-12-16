import { INestApplication } from '@nestjs/common';
import request from 'supertest';

describe('client IP behind a proxy (TRUST_PROXY_HOPS=1, as on Railway)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());
  const login = (headers: Record<string, string>) => http().post('/api/v1/auth/login').set(headers).send({ email: 'demo@example.com', password: 'Wrong1234' });
  /** Uses up the login bucket (5 per minute in tests) of whoever sends these headers. */
  const exhaust = async (headers: Record<string, string>) => {
    for (let i = 0; i < 5; i++) await login(headers).expect(401);
    await login(headers).expect(429);
  };

  beforeAll(async () => {
    process.env.TRUST_PROXY_HOPS = '1';
    const { createTestApp } = await import('../helpers/app'); // the environment is read when the app module is imported
    app = await createTestApp();
  });
  beforeEach(async () => {
    await http().post('/api/v1/test/reset').send({}).expect(201);
  });
  afterAll(async () => {
    delete process.env.TRUST_PROXY_HOPS;
    await app.close();
  });

  it('two clients told apart by X-Forwarded-For have their own buckets', async () => {
    await exhaust({ 'X-Forwarded-For': '198.51.100.1' });
    await login({ 'X-Forwarded-For': '198.51.100.2' }).expect(401);
  });

  it('two clients told apart by X-Real-IP have their own buckets', async () => {
    await exhaust({ 'X-Real-IP': '203.0.113.1' });
    await login({ 'X-Real-IP': '203.0.113.2' }).expect(401);
  });

  it('X-Real-IP wins: a forged X-Forwarded-For opens no new bucket, and a value that is no address is ignored', async () => {
    await exhaust({ 'X-Real-IP': '203.0.113.3' });
    await login({ 'X-Real-IP': '203.0.113.3', 'X-Forwarded-For': '192.0.2.99' }).expect(429);
    await exhaust({ 'X-Real-IP': 'not-an-address', 'X-Forwarded-For': '192.0.2.7' });
    await login({ 'X-Forwarded-For': '192.0.2.7' }).expect(429);
  });
});
