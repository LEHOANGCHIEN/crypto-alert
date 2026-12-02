import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createTestApp } from '../helpers/app';

/** Phase 7c4: UserSettings fields (API.md §2, §3.2), the `system` theme and the migration defaults (DATABASE.md §3.7). */
describe('user settings (real test DB)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  const DEFAULTS = { fontSize: 'md', reduceMotion: false, numberFormat: null, defaultInterval: '1h' };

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

  async function register() {
    const res = await http().post('/api/v1/auth/register').send({ email: 'set.user@example.com', password: 'Passw0rdX', displayName: 'Set User' }).expect(201);
    return { token: res.body.data.accessToken as string, user: res.body.data.user, userId: res.body.data.user.id as number };
  }
  const patch = (token: string, body: object) => http().patch('/api/v1/users/me/settings').set('Authorization', `Bearer ${token}`).send(body);

  it('a new user has the migration defaults, also in GET /users/me', async () => {
    const { token, user } = await register();
    expect(user.settings).toEqual({ locale: 'vi', theme: 'dark', timezone: 'Asia/Ho_Chi_Minh', ...DEFAULTS });
    const me = await http().get('/api/v1/users/me').set('Authorization', `Bearer ${token}`).expect(200);
    expect(me.body.data.settings).toEqual(user.settings);
  });

  it('every field can be changed on its own and is returned in full', async () => {
    const { token } = await register();
    expect((await patch(token, { theme: 'system' }).expect(200)).body.data.theme).toBe('system');
    expect((await patch(token, { fontSize: 'xl' }).expect(200)).body.data.fontSize).toBe('xl');
    expect((await patch(token, { reduceMotion: true }).expect(200)).body.data.reduceMotion).toBe(true);
    expect((await patch(token, { reduceMotion: false }).expect(200)).body.data.reduceMotion).toBe(false); // false is a value, not "missing"
    expect((await patch(token, { numberFormat: 'dot_decimal' }).expect(200)).body.data.numberFormat).toBe('dot_decimal');
    const last = await patch(token, { defaultInterval: '4h' }).expect(200);
    expect(last.body.data).toEqual({ locale: 'vi', theme: 'system', timezone: 'Asia/Ho_Chi_Minh', fontSize: 'xl', reduceMotion: false, numberFormat: 'dot_decimal', defaultInterval: '4h' });
  });

  it('numberFormat null resets it to "follow the language"', async () => {
    const { token } = await register();
    await patch(token, { numberFormat: 'comma_decimal' }).expect(200);
    const res = await patch(token, { numberFormat: null }).expect(200);
    expect(res.body.data.numberFormat).toBeNull();
  });

  it('validation: INVALID_ENUM / INVALID_TYPE / REQUIRED, nothing saved on error', async () => {
    const { token } = await register();
    const bad = async (body: object, field: string, code: string) => {
      const res = await patch(token, body).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details).toEqual([{ field, code }]);
    };
    await bad({ theme: 'sepia' }, 'theme', 'INVALID_ENUM');
    await bad({ fontSize: 'huge' }, 'fontSize', 'INVALID_ENUM');
    await bad({ numberFormat: 'space' }, 'numberFormat', 'INVALID_ENUM');
    await bad({ defaultInterval: '5m' }, 'defaultInterval', 'INVALID_ENUM'); // 5m exists on the chart but is not a default option
    await bad({ reduceMotion: 'yes' }, 'reduceMotion', 'INVALID_TYPE');
    await bad({ fontSize: 5 }, 'fontSize', 'INVALID_ENUM'); // same convention as locale: a non-string on an enum field is an enum error
    const empty = await patch(token, {}).expect(400);
    expect(empty.body.error.details).toEqual([{ field: 'settings', code: 'REQUIRED' }]);
    const me = await http().get('/api/v1/users/me').set('Authorization', `Bearer ${token}`).expect(200);
    expect(me.body.data.settings).toEqual({ locale: 'vi', theme: 'dark', timezone: 'Asia/Ho_Chi_Minh', ...DEFAULTS });
  });

  it('register accepts theme "system"', async () => {
    const res = await http().post('/api/v1/auth/register').send({ email: 'sys.user@example.com', password: 'Passw0rdX', displayName: 'Sys User', theme: 'system' }).expect(201);
    expect(res.body.data.user.settings.theme).toBe('system');
  });

  it('a settings row that exists without the new values reads as defaults, and the DB rejects a bad default_interval', async () => {
    const { userId } = await register();
    await expect(prisma.$executeRawUnsafe(`UPDATE user_settings SET default_interval = '5m' WHERE user_id = ${userId}`)).rejects.toThrow(/user_settings_default_interval_check/);
    const row = await prisma.userSettings.findUniqueOrThrow({ where: { userId } });
    expect(row).toMatchObject({ fontSize: 'md', reduceMotion: false, numberFormat: null, defaultInterval: '1h' });
  });
});
