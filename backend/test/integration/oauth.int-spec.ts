import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from '../helpers/app';

describe('Google sign-in (mock provider, real test DB)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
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
      expect(res.body).toEqual({ success: true, data: { google: true } });
    });

    it('enabled:false hides Google, enabled:true shows it again, reset restores on', async () => {
      await http().post('/api/v1/test/oauth/google/enabled').send({ enabled: false }).expect(201).expect({ success: true, data: { ok: true } });
      expect((await http().get('/api/v1/auth/providers').expect(200)).body.data).toEqual({ google: false });
      await http().post('/api/v1/test/oauth/google/enabled').send({ enabled: true }).expect(201);
      expect((await http().get('/api/v1/auth/providers').expect(200)).body.data).toEqual({ google: true });
      await http().post('/api/v1/test/oauth/google/enabled').send({ enabled: false }).expect(201);
      await http().post('/api/v1/test/reset').expect(201);
      expect((await http().get('/api/v1/auth/providers').expect(200)).body.data).toEqual({ google: true });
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
});
