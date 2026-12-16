import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { KLINES_PER_MINUTE } from '../../src/modules/market/klines-rate-limit.guard';
import { createTestApp } from '../helpers/app';

describe('HTTP hardening (Phase 8 §4)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());
  const klines = () => http().get('/api/v1/market/klines?symbol=BTCUSDT&interval=1h&limit=10');

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await http().post('/api/v1/test/reset').send({}).expect(201);
  });
  afterAll(async () => {
    await app.close();
  });

  it('sends the security headers; no HSTS and no HTTPS upgrade outside production', async () => {
    const res = await http().get('/api/v1/health').expect(200);
    expect(res.headers['content-security-policy']).toBe(
      "default-src 'self';script-src 'self';style-src 'self' 'unsafe-inline';img-src 'self' data: blob: https:;media-src 'self';font-src 'self';connect-src 'self';object-src 'none';frame-ancestors 'none';base-uri 'self';form-action 'self'",
    );
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['strict-transport-security']).toBeUndefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it(`candles: ${KLINES_PER_MINUTE} requests per minute and IP, then RATE_LIMITED with Retry-After`, async () => {
    for (let i = 0; i < KLINES_PER_MINUTE; i++) await klines().expect(200);
    const refused = await klines().expect(429);
    expect(refused.body).toEqual({ success: false, error: { code: 'RATE_LIMITED' } });
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
    await http().get('/api/v1/market/tickers').expect(200); // only the candles are counted
  });

  it('without a proxy (TRUST_PROXY_HOPS=0) no header can pick another rate-limit bucket', async () => {
    const login = (n: number) => http().post('/api/v1/auth/login').set('X-Real-IP', `203.0.113.${n}`).set('X-Forwarded-For', `198.51.100.${n}`).send({ email: 'demo@example.com', password: 'Wrong1234' });
    for (let n = 1; n <= 5; n++) await login(n).expect(401);
    await login(6).expect(429);
  });
});
