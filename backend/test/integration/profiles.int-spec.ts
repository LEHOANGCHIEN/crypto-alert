import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createTestApp } from '../helpers/app';

describe('usernames and public profiles (real test DB)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  const register = (email: string, displayName: string) => http().post('/api/v1/auth/register').send({ email, password: 'Passw0rdX', displayName });
  const bearer = (r: request.Response) => ({ Authorization: `Bearer ${r.body.data.accessToken}` });
  const patch = (auth: Record<string, string>, body: object) => http().patch('/api/v1/users/me').set(auth).send(body);

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await http().post('/api/v1/test/reset').expect(201);
  });
  afterAll(async () => {
    await app.close();
  });

  it('a new user gets a username from the display name, never from the email', async () => {
    const r = await register('secret.mailbox@example.com', 'Lê Hoàng Chiến').expect(201);
    expect(r.body.data.user).toMatchObject({ username: 'le_hoang_chien', bio: null, role: 'user' });
    expect((await register('another@example.com', 'LÊ HOÀNG CHIẾN').expect(201)).body.data.user.username).toBe('le_hoang_chien_1');
    expect((await register('third@example.com', 'Admin').expect(201)).body.data.user.username).toBe('admin_1');
    expect((await prisma.user.findUniqueOrThrow({ where: { email: 'demo@example.com' } })).username).toBe('demo');
  });

  it('people with the same name who register at the same moment all get an account', async () => {
    const answers = await Promise.all([1, 2, 3, 4].map((i) => register(`same${i}@example.com`, 'Same Name')));
    expect(answers.map((a) => a.status)).toEqual([201, 201, 201, 201]);
    expect(new Set(answers.map((a) => a.body.data.user.username))).toEqual(new Set(['same_name', 'same_name_1', 'same_name_2', 'same_name_3']));
  });

  it('the same email twice at the same moment is still EMAIL_TAKEN', async () => {
    const answers = await Promise.all([1, 2].map((i) => register('race@example.com', `Racer ${i}`)));
    expect(answers.map((a) => a.status).sort()).toEqual([201, 409]);
    expect(answers.find((a) => a.status === 409)!.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('PATCH /users/me changes name, username and bio, each on its own', async () => {
    const auth = bearer(await register('owner@example.com', 'Owner Person').expect(201));
    expect((await patch(auth, { username: ' New_Name1 ' }).expect(200)).body.data).toMatchObject({ username: 'new_name1', displayName: 'Owner Person', bio: null });
    expect((await patch(auth, { bio: '  I trade\n\nBTC <b>daily</b> ' }).expect(200)).body.data).toMatchObject({ username: 'new_name1', bio: 'I trade BTC <b>daily</b>' });
    expect((await patch(auth, { displayName: 'Renamed' }).expect(200)).body.data).toMatchObject({ displayName: 'Renamed', bio: 'I trade BTC <b>daily</b>' });
    expect((await patch(auth, { bio: '   ' }).expect(200)).body.data.bio).toBeNull();
    expect((await patch(auth, { bio: 'x'.repeat(160) }).expect(200)).body.data.bio).toHaveLength(160);
    expect((await patch(auth, { bio: null }).expect(200)).body.data.bio).toBeNull();
    expect((await patch(auth, { username: 'demo' }).expect(409)).body.error.code).toBe('USERNAME_TAKEN');
    expect((await patch(auth, { username: 'new_name1' }).expect(200)).body.data.username).toBe('new_name1'); // unchanged is fine

    const details = async (body: object) => (await patch(auth, body).expect(400)).body.error.details;
    expect(await details({})).toEqual([{ field: 'displayName', code: 'REQUIRED' }]);
    expect(await details({ username: 'Admin' })).toEqual([{ field: 'username', code: 'RESERVED' }]);
    for (const bad of ['ab', 'a b c', 'tên_việt', 'x'.repeat(21), '']) expect(await details({ username: bad })).toEqual([{ field: 'username', code: 'INVALID_FORMAT' }]);
    expect(await details({ username: null })).toHaveLength(1);
    expect(await details({ displayName: null })).toEqual([{ field: 'displayName', code: 'REQUIRED' }]);
    expect(await details({ bio: 'x'.repeat(161) })).toEqual([{ field: 'bio', code: 'TOO_LONG', params: { max: 160 } }]);
    expect(await details({ role: 'admin' })).toEqual([{ field: 'role', code: 'UNKNOWN_FIELD' }]);
  });

  it('GET /users/:username shows public fields only; the month of joining, not the day', async () => {
    const auth = bearer(await register('private@example.com', 'Public Person').expect(201));
    await patch(auth, { bio: 'Hello' }).expect(200);
    const me = (await http().get('/api/v1/users/me').set(auth).expect(200)).body.data as { createdAt: string };
    const res = await http().get('/api/v1/users/Public_Person').expect(200);
    expect(res.body.data).toEqual({ username: 'public_person', displayName: 'Public Person', bio: 'Hello', joinedAt: me.createdAt.slice(0, 7), followers: 0, following: 0, ideas: 0, minds: 0, followedByMe: false });
    expect(res.text).not.toMatch(/private@|"id"|role/);
    await http().get('/api/v1/users/nobody_here').expect(404).expect((r) => expect(r.body.error.code).toBe('USER_NOT_FOUND'));
    await http().get('/api/v1/users/demo').set('Authorization', 'Bearer garbage').expect(401);
  });

  it('test endpoints set the role and verify an address', async () => {
    const r = await register('role@example.com', 'Role Person').expect(201);
    expect(r.body.data.user).toMatchObject({ role: 'user', emailVerified: false });
    await http().post('/api/v1/test/users/role').send({ email: 'role@example.com', role: 'admin' }).expect(201);
    await http().post('/api/v1/test/users/verify-email').send({ email: 'role@example.com' }).expect(201);
    expect((await http().get('/api/v1/users/me').set(bearer(r)).expect(200)).body.data).toMatchObject({ role: 'admin', emailVerified: true });
    await http().post('/api/v1/test/users/role').send({ email: 'nobody@example.com', role: 'admin' }).expect(404);
  });
});
