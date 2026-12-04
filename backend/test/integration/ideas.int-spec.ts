import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createTestApp } from '../helpers/app';
import { chartState } from '../helpers/chart-state';
import { addIdea, addUser, BODY, ideaData, postIdea, type TestUser } from '../helpers/community';
import { pngImage, webpImage } from '../helpers/images';

const DAY = 86_400_000;

describe('ideas (real test DB)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let alice: TestUser;
  let bob: TestUser;
  let admin: TestUser;
  const http = () => request(app.getHttpServer());
  const get = (path: string, as?: TestUser) => http().get(`/api/v1${path}`).set(as?.auth ?? {});
  const code = async (req: request.Test, status: number) => (await req.expect(status)).body.error.code as string;
  const ids = async (path: string, as?: TestUser) => ((await get(path, as).expect(200)).body.data.items as { id: number }[]).map((i) => i.id);

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await http().post('/api/v1/test/reset').expect(201);
    [alice, bob, admin] = [await addUser(app, 'Alice'), await addUser(app, 'Bob'), await addUser(app, 'Root_Admin', { role: 'admin' })];
  });
  afterAll(async () => {
    await app.close();
  });

  it('publishes an idea with its picture and chart state', async () => {
    const res = await postIdea(app, alice, ideaData({ title: '  BTC <b>sắp</b>\nphá vỡ  ', body: `${BODY}\r\n\r\nhttps://example.com\u0000` })).expect(201);
    expect(res.body.data).toEqual({
      id: expect.any(Number), symbol: 'BTCUSDT', interval: '4h', direction: 'long', title: 'BTC <b>sắp</b> phá vỡ', body: `${BODY}\n\nhttps://example.com`, author: { username: 'alice', displayName: 'Alice' },
      likeCount: 0, commentCount: 0, likedByMe: false, canEdit: true, status: 'published', createdAt: expect.any(String), editedAt: null, chartState: chartState(),
    }); // prettier-ignore
    const { id } = res.body.data;
    expect((await get(`/ideas/${id}`).expect(200)).body.data).toMatchObject({ id, canEdit: false });
    expect(await prisma.idea.findUniqueOrThrow({ where: { id } })).toMatchObject({ modStatus: 'PENDING', modAttempts: 0, modInputHash: null, contentHash: expect.stringMatching(/^[0-9a-f]{64}$/) });

    const png = await get(`/ideas/${id}/image`).expect(200);
    expect(png.headers).toMatchObject({ 'content-type': 'image/png', 'x-content-type-options': 'nosniff', 'content-disposition': 'inline', 'cache-control': 'public, max-age=31536000, immutable' });
    expect(Buffer.compare(png.body as Buffer, pngImage(800, 600))).toBe(0);
  });

  it('believes the bytes, not the declared type', async () => {
    const webp = webpImage('VP8L', 1600, 900);
    const { id } = (await postIdea(app, alice, ideaData(), webp, 'text/html').expect(201)).body.data;
    expect((await get(`/ideas/${id}/image`).expect(200)).headers['content-type']).toBe('image/webp');
    expect(await prisma.ideaImage.findUniqueOrThrow({ where: { ideaId: id }, select: { mime: true, width: true, height: true } })).toEqual({ mime: 'image/webp', width: 1600, height: 900 });

    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><script>alert(1)</script></svg>');
    for (const bad of [svg, Buffer.from('just text'), pngImage(100, 100), pngImage(2001, 600), Buffer.concat([pngImage(800, 600), Buffer.alloc(1_048_576)])]) {
      expect(await code(postIdea(app, alice, ideaData(), bad), 400)).toBe('IMAGE_INVALID');
    }
    expect(await code(postIdea(app, alice, ideaData(), null), 400)).toBe('IMAGE_INVALID');
    expect(await code(postIdea(app, alice).attach('image', pngImage(800, 600), 'second.png'), 400)).toBe('IMAGE_INVALID');
    expect(await code(postIdea(app, alice).attach('other', pngImage(800, 600), 'other.png'), 400)).toBe('IMAGE_INVALID');
    expect(await prisma.idea.count()).toBe(1);
  });

  it('checks every field', async () => {
    const details = async (data: unknown) => (await postIdea(app, alice, data).expect(400)).body.error.details;
    expect(await details(ideaData({ title: ' long  enough ', body: 'x'.repeat(99) }))).toEqual([{ field: 'body', code: 'TOO_SHORT', params: { min: 100 } }]);
    expect(await details(ideaData({ title: 'x'.repeat(121), body: 'x'.repeat(5001) }))).toEqual([{ field: 'title', code: 'TOO_LONG', params: { max: 120 } }, { field: 'body', code: 'TOO_LONG', params: { max: 5000 } }]);
    expect(await details(ideaData({ title: 'a          b' }))).toEqual([{ field: 'title', code: 'TOO_SHORT', params: { min: 10 } }]);
    expect(await details(ideaData({ direction: 'up' }))).toEqual([{ field: 'direction', code: 'INVALID_ENUM' }]);
    expect(await details(ideaData({ interval: '2h' }))).toEqual([{ field: 'interval', code: 'INVALID_ENUM' }]);
    expect(await details(ideaData({ interval: '1h' }))).toEqual([{ field: 'chartState', code: 'INVALID_FORMAT' }]);
    expect(await details(ideaData({ chartState: undefined }))).toEqual([{ field: 'chartState', code: 'REQUIRED' }]);
    expect(await details(ideaData({ status: 'PUBLISHED' }))).toEqual([{ field: 'status', code: 'UNKNOWN_FIELD' }]);
    for (const text of ['{', '[]', 'null', '"x"']) expect(await details(text)).toEqual([{ field: 'data', code: 'INVALID_FORMAT' }]);
    expect((await http().post('/api/v1/ideas').set(alice.auth).send({ ...ideaData() }).expect(400)).body.error.details).toEqual([{ field: 'data', code: 'REQUIRED' }]);
    expect(await code(postIdea(app, alice, ideaData({ symbol: 'NOPEUSDT', chartState: chartState({ symbol: 'NOPEUSDT' }) })), 404)).toBe('SYMBOL_NOT_FOUND');
  });

  it('needs a login and a verified email', async () => {
    expect(await code(postIdea(app, null), 401)).toBe('UNAUTHENTICATED');
    expect(await code(postIdea(app, await addUser(app, 'Unverified', { verified: false })), 403)).toBe('EMAIL_NOT_VERIFIED');
    expect(await prisma.idea.count()).toBe(0);
  });

  it('5 ideas per hour and person; refused ones do not count', async () => {
    for (let i = 0; i < 3; i++) await postIdea(app, alice, ideaData(), Buffer.from('no picture')).expect(400);
    for (let i = 0; i < 5; i++) await postIdea(app, alice).expect(201);
    const res = await postIdea(app, alice).expect(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(3500);
    await postIdea(app, bob).expect(201);
  });

  it('hidden and removed ideas exist for their author and admins only, deleted ones for nobody', async () => {
    const { id } = (await postIdea(app, alice).expect(201)).body.data;
    for (const status of ['HIDDEN', 'REMOVED', 'DELETED'] as const) {
      await prisma.idea.update({ where: { id }, data: { status } });
      const expected = status === 'DELETED' ? [404, 404, 404, 404] : [404, 404, 200, 200];
      for (const [i, viewer] of [undefined, bob, alice, admin].entries()) {
        const detail = await get(`/ideas/${id}`, viewer).expect(expected[i]);
        const image = await get(`/ideas/${id}/image`, viewer).expect(expected[i]);
        if (expected[i] === 200) {
          expect(detail.body.data).toMatchObject({ status: status.toLowerCase(), canEdit: viewer === alice });
          expect(image.headers['cache-control']).toBe('private, no-store');
        } else expect([detail.body.error.code, image.body.error.code]).toEqual(['IDEA_NOT_FOUND', 'IDEA_NOT_FOUND']);
        for (const list of ['/ideas', '/ideas?sort=popular', '/ideas?author=alice', '/ideas?symbol=BTCUSDT']) expect(await ids(list, viewer)).toEqual([]);
      }
      expect(await ids('/ideas?mine=true', alice)).toEqual(status === 'DELETED' ? [] : [id]);
      expect(await ids('/ideas?mine=true', bob)).toEqual([]);
      expect((await get('/users/alice', alice).expect(200)).body.data.ideas).toBe(0);
    }
  });

  it('only the author edits and deletes', async () => {
    const { id } = (await postIdea(app, alice).expect(201)).body.data;
    const patch = (as: TestUser, body: object) => http().patch(`/api/v1/ideas/${id}`).set(as.auth).send(body);
    for (const other of [bob, admin]) {
      expect(await code(patch(other, { title: 'Somebody else was here' }), 404)).toBe('IDEA_NOT_FOUND');
      expect(await code(http().delete(`/api/v1/ideas/${id}`).set(other.auth), 404)).toBe('IDEA_NOT_FOUND');
    }
    expect((await patch(alice, {}).expect(400)).body.error.details).toEqual([{ field: 'title', code: 'REQUIRED' }]);
    expect((await patch(alice, { symbol: 'ETHUSDT' }).expect(400)).body.error.details).toEqual([{ field: 'symbol', code: 'UNKNOWN_FIELD' }]);
    expect((await patch(alice, { title: 'BTC sắp phá vỡ kháng cự' }).expect(200)).body.data.editedAt).toBeNull(); // nothing changed

    await prisma.idea.update({ where: { id }, data: { status: 'HIDDEN', hiddenBy: 'AI', modStatus: 'BLOCK', modAttempts: 2, modCategories: ['spam'], modInputHash: 'a'.repeat(64) } });
    expect((await patch(alice, { direction: 'short' }).expect(200)).body.data).toMatchObject({ direction: 'short', editedAt: expect.any(String) });
    expect(await prisma.idea.findUniqueOrThrow({ where: { id } })).toMatchObject({ modStatus: 'BLOCK', modAttempts: 2 }); // the text is the same
    const edited = (await patch(alice, { title: 'Một tiêu đề khác hẳn' }).expect(200)).body.data;
    expect(edited).toMatchObject({ title: 'Một tiêu đề khác hẳn', status: 'hidden', chartState: chartState() });
    expect(await prisma.idea.findUniqueOrThrow({ where: { id } })).toMatchObject({ modStatus: 'PENDING', modAttempts: 0, modCategories: [], status: 'HIDDEN' });

    expect((await http().delete(`/api/v1/ideas/${id}`).set(alice.auth).expect(200)).body).toEqual({ success: true, data: null });
    expect(await code(get(`/ideas/${id}`, alice), 404)).toBe('IDEA_NOT_FOUND');
    expect(await code(patch(alice, { direction: 'long' }), 404)).toBe('IDEA_NOT_FOUND');
    expect(await prisma.ideaImage.count()).toBe(0);
  });

  it('latest: newest first, pages without gaps or repeats, also when new ideas arrive in between', async () => {
    const at = new Date('2026-12-01T10:00:00Z');
    const made: number[] = [];
    for (let i = 0; i < 7; i++) made.push((await addIdea(app, i % 2 ? alice : bob, { createdAt: new Date(at.getTime() + Math.floor(i / 2) * 1000), symbol: i % 3 ? 'BTCUSDT' : 'ETHUSDT' })).id);
    const seen: number[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 4; page++) {
      const data = (await get(`/ideas?limit=2${cursor ? `&cursor=${cursor}` : ''}`).expect(200)).body.data as { items: { id: number }[]; nextCursor: string | null };
      seen.push(...data.items.map((i) => i.id));
      cursor = data.nextCursor;
      if (page === 0) await addIdea(app, alice);
    }
    expect(seen).toEqual([...made].reverse());
    expect(cursor).toBeNull();
    expect(await ids('/ideas?symbol=ethusdt')).toEqual([made[6], made[3], made[0]]);
    expect((await ids('/ideas?author=BOB'))).toEqual([made[6], made[4], made[2], made[0]]);
    expect(await code(get('/ideas?symbol=NOPEUSDT'), 404)).toBe('SYMBOL_NOT_FOUND');
    expect(await code(get('/ideas?author=nobody'), 404)).toBe('USER_NOT_FOUND');
    for (const bad of ['cursor=abc', 'limit=51', 'sort=best', 'mine=1', 'foo=1']) expect(await code(get(`/ideas?${bad}`), 400)).toBe('VALIDATION_ERROR');
  });

  it('following: only people I follow; guests are asked to log in', async () => {
    const [mine, theirs] = [await addIdea(app, alice), await addIdea(app, bob)];
    await prisma.follow.create({ data: { followerId: alice.id, followeeId: bob.id } });
    expect(await ids('/ideas?sort=following', alice)).toEqual([theirs.id]);
    expect(await ids('/ideas?sort=following', bob)).toEqual([]);
    expect(await ids('/ideas', alice)).toEqual([theirs.id, mine.id]);
    for (const q of ['sort=following', 'mine=true']) expect(await code(get(`/ideas?${q}`), 401)).toBe('UNAUTHENTICATED');
  });

  it('popular: likes of the last 7 days on ideas of the last 30 days, then newest; the same order on every page', async () => {
    const now = Date.now();
    const fans = await Promise.all(Array.from({ length: 4 }, (_, i) => addUser(app, `Fan${i}`)));
    const idea = async (ageDays: number, likeAgesDays: number[], symbol = 'BTCUSDT') => {
      const row = await addIdea(app, bob, { createdAt: new Date(now - ageDays * DAY), symbol });
      await prisma.like.createMany({ data: likeAgesDays.map((d, i) => ({ userId: fans[i].id, ideaId: row.id, createdAt: new Date(now - d * DAY) })) });
      return row.id;
    };
    const oldLikes = await idea(20, [8, 9, 10, 11]); // 4 likes, none of this week
    const two = await idea(10, [1, 2, 9]);
    const three = await idea(29, [1, 2, 3]);
    const twoNewer = await idea(5, [1, 1], 'ETHUSDT');
    await idea(31, [1, 1, 1, 1]); // too old
    const fresh = await idea(1, []);
    const expected = [three, twoNewer, two, fresh, oldLikes];
    expect(await ids('/ideas?sort=popular')).toEqual(expected);
    expect(await ids('/ideas?sort=popular&symbol=ETHUSDT')).toEqual([twoNewer]);
    expect(await ids('/ideas?sort=popular&author=alice')).toEqual([]);

    const first = (await get('/ideas?sort=popular&limit=2').expect(200)).body.data as { items: { id: number }[]; nextCursor: string };
    await prisma.like.createMany({ data: fans.map((f) => ({ userId: f.id, ideaId: fresh, createdAt: new Date() })) }); // likes after the first page do not move anything
    const rest = (await get(`/ideas?sort=popular&limit=10&cursor=${first.nextCursor}`).expect(200)).body.data as { items: { id: number }[]; nextCursor: null };
    expect([...first.items, ...rest.items].map((i) => i.id)).toEqual(expected);
    expect(rest.nextCursor).toBeNull();
    expect(await ids('/ideas?sort=popular&limit=1')).toEqual([fresh]);
    expect(await code(get(`/ideas?cursor=${first.nextCursor}`), 400)).toBe('VALIDATION_ERROR');
  });
});
