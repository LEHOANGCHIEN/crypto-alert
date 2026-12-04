import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { ReactionsService } from '../../src/modules/community/reactions.service';
import { createTestApp } from '../helpers/app';
import { addIdea, addMind, addUser, type TestUser } from '../helpers/community';

type Comment = { id: number; parentId: number | null; author: { username: string } | null; body: string | null; status: string; canEdit: boolean; editedAt: string | null; replies?: Comment[] };

describe('minds, comments, likes, follows, votes (real test DB)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let alice: TestUser;
  let bob: TestUser;
  let carol: TestUser;
  let admin: TestUser;
  const http = () => request(app.getHttpServer());
  const call = (method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, as?: TestUser, body?: object) => http()[method](`/api/v1${path}`).set(as?.auth ?? {}).send(body);
  const ok = async <T>(...args: Parameters<typeof call>): Promise<T> => {
    const res = await call(...args);
    if (res.status >= 300) throw new Error(`${args[0]} ${args[1]} → ${res.status} ${res.text}`);
    return res.body.data as T;
  };
  const fails = async (status: number, code: string, ...args: Parameters<typeof call>) => {
    const res = await call(...args);
    expect([res.status, res.body.error?.code]).toEqual([status, code]);
    return res;
  };
  const ids = async (path: string, as?: TestUser) => (await ok<{ items: { id: number }[] }>('get', path, as)).items.map((i) => i.id);

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await http().post('/api/v1/test/reset').expect(201);
    [alice, bob, carol] = [await addUser(app, 'Alice'), await addUser(app, 'Bob'), await addUser(app, 'Carol')];
    admin = await addUser(app, 'Root_Admin', { role: 'admin' });
  });
  afterAll(async () => {
    await app.close();
  });

  describe('minds', () => {
    it('post, read, edit, delete; lists by coin, author and followed people', async () => {
      const mind = await ok<{ id: number }>('post', '/minds', alice, { symbol: 'btcusdt', body: ' <script>alert(1)</script>\r\nBTC ' });
      expect(mind).toEqual({ id: mind.id, symbol: 'BTCUSDT', body: '<script>alert(1)</script>\nBTC', author: { username: 'alice', displayName: 'Alice' }, likeCount: 0, commentCount: 0, likedByMe: false, canEdit: true, status: 'published', createdAt: expect.any(String), editedAt: null });
      expect(await ok('get', `/minds/${mind.id}`)).toEqual({ ...mind, canEdit: false });
      const eth = await addMind(app, bob, { symbol: 'ETHUSDT' });
      expect(await ids('/minds')).toEqual([eth.id, mind.id]);
      expect(await ids('/minds?symbol=BTCUSDT')).toEqual([mind.id]);
      expect(await ids('/minds?author=bob')).toEqual([eth.id]);
      await ok('put', '/users/bob/follow', alice);
      expect(await ids('/minds?sort=following', alice)).toEqual([eth.id]);
      await fails(401, 'UNAUTHENTICATED', 'get', '/minds?sort=following');
      await fails(400, 'VALIDATION_ERROR', 'get', '/minds?sort=popular');

      expect(await ok('patch', `/minds/${mind.id}`, alice, { body: 'Edited' })).toMatchObject({ body: 'Edited', editedAt: expect.any(String) });
      for (const other of [bob, admin]) {
        await fails(404, 'MIND_NOT_FOUND', 'patch', `/minds/${mind.id}`, other, { body: 'Hacked' });
        await fails(404, 'MIND_NOT_FOUND', 'delete', `/minds/${mind.id}`, other);
      }
      await ok('delete', `/minds/${mind.id}`, alice);
      await fails(404, 'MIND_NOT_FOUND', 'get', `/minds/${mind.id}`, alice);
      expect(await ids('/minds?mine=true', alice)).toEqual([]);
    });

    it('validation, verified email, 20 per hour', async () => {
      expect((await fails(400, 'VALIDATION_ERROR', 'post', '/minds', alice, { symbol: 'BTCUSDT', body: ' \n ' })).body.error.details).toEqual([{ field: 'body', code: 'REQUIRED' }]);
      expect((await fails(400, 'VALIDATION_ERROR', 'post', '/minds', alice, { symbol: 'BTCUSDT', body: 'x'.repeat(1001) })).body.error.details).toEqual([{ field: 'body', code: 'TOO_LONG', params: { max: 1000 } }]);
      await fails(404, 'SYMBOL_NOT_FOUND', 'post', '/minds', alice, { symbol: 'NOPEUSDT', body: 'x' });
      await fails(401, 'UNAUTHENTICATED', 'post', '/minds', undefined, { symbol: 'BTCUSDT', body: 'x' });
      await fails(403, 'EMAIL_NOT_VERIFIED', 'post', '/minds', await addUser(app, 'Unverified', { verified: false }), { symbol: 'BTCUSDT', body: 'x' });
      for (let i = 0; i < 20; i++) await ok('post', '/minds', alice, { symbol: 'BTCUSDT', body: `Mind ${i}` });
      const limited = await fails(429, 'RATE_LIMITED', 'post', '/minds', alice, { symbol: 'BTCUSDT', body: 'One too many' });
      expect(Number(limited.headers['retry-after'])).toBeGreaterThan(3500);
    });
  });

  describe('comments', () => {
    const threads = async (path: string, as?: TestUser) => (await ok<{ items: Comment[] }>('get', `${path}/comments`, as)).items;
    const count = async (path: string) => (await ok<{ commentCount: number }>('get', path)).commentCount;
    const add = (path: string, as: TestUser, body: string, parentId?: number) => ok<Comment>('post', `${path}/comments`, as, { body, ...(parentId && { parentId }) });

    it('one reply level, oldest first, counted; the same on ideas and minds', async () => {
      for (const path of [`/ideas/${(await addIdea(app, alice)).id}`, `/minds/${(await addMind(app, alice)).id}`]) {
        const first = await add(path, bob, 'First');
        const second = await add(path, carol, 'Second');
        const reply = await add(path, alice, 'Reply', first.id);
        const deeper = await add(path, carol, 'Reply to the reply', reply.id);
        expect([reply.parentId, deeper.parentId]).toEqual([first.id, first.id]);
        const list = await threads(path, alice);
        expect(list.map((c) => [c.body, c.replies!.map((r) => r.body)])).toEqual([['First', ['Reply', 'Reply to the reply']], ['Second', []]]);
        expect(list[0].replies!.map((r) => r.canEdit)).toEqual([true, false]);
        expect(await count(path)).toBe(4);
        expect((await ok<{ items: { commentCount: number }[] }>('get', path.startsWith('/ideas') ? '/ideas' : '/minds')).items[0].commentCount).toBe(4);
        expect(second.author).toEqual({ username: 'carol', displayName: 'Carol' });

        const page = await ok<{ items: Comment[]; nextCursor: string }>('get', `${path}/comments?limit=1`);
        expect(page.items.map((c) => c.id)).toEqual([first.id]);
        expect((await ok<{ items: Comment[]; nextCursor: null }>('get', `${path}/comments?limit=1&cursor=${page.nextCursor}`))).toMatchObject({ items: [{ id: second.id }], nextCursor: null });
      }
    });

    it('a parent must be readable and on the same page', async () => {
      const [a, b] = [await addIdea(app, alice), await addIdea(app, alice)];
      const other = await add(`/ideas/${b.id}`, bob, 'On the other idea');
      await fails(404, 'COMMENT_NOT_FOUND', 'post', `/ideas/${a.id}/comments`, bob, { body: 'x', parentId: other.id });
      await fails(404, 'COMMENT_NOT_FOUND', 'post', `/ideas/${a.id}/comments`, bob, { body: 'x', parentId: 999_999 });
      await ok('delete', `/comments/${other.id}`, bob);
      await fails(404, 'COMMENT_NOT_FOUND', 'post', `/ideas/${b.id}/comments`, carol, { body: 'x', parentId: other.id });
      expect([await count(`/ideas/${a.id}`), await count(`/ideas/${b.id}`)]).toEqual([0, 0]);
    });

    it('edit and delete: own comments only; a deleted one stays while it has replies', async () => {
      const path = `/ideas/${(await addIdea(app, alice)).id}`;
      const top = await add(path, bob, 'Top');
      const reply = await add(path, carol, 'Reply', top.id);
      expect(await ok('patch', `/comments/${top.id}`, bob, { body: 'Top (2)' })).toMatchObject({ body: 'Top (2)', editedAt: expect.any(String) });
      for (const other of [alice, carol, admin]) {
        await fails(404, 'COMMENT_NOT_FOUND', 'patch', `/comments/${top.id}`, other, { body: 'Hacked' });
        await fails(404, 'COMMENT_NOT_FOUND', 'delete', `/comments/${top.id}`, other);
      }
      await ok('delete', `/comments/${top.id}`, bob);
      await fails(404, 'COMMENT_NOT_FOUND', 'delete', `/comments/${top.id}`, bob); // counted once
      for (const viewer of [undefined, bob, admin]) {
        expect(await threads(path, viewer)).toEqual([expect.objectContaining({ id: top.id, author: null, body: null, status: 'deleted', canEdit: false, editedAt: null, replies: [expect.objectContaining({ body: 'Reply' })] })]);
      }
      expect(await count(path)).toBe(1);
      await ok('delete', `/comments/${reply.id}`, carol);
      expect(await threads(path)).toEqual([]);
      expect(await count(path)).toBe(0);
    });

    it('a hidden comment is readable for its author and admins; others see its place only while there are replies', async () => {
      const path = `/minds/${(await addMind(app, alice)).id}`;
      const [top, alone] = [await add(path, bob, 'Top'), await add(path, bob, 'Alone')];
      const reply = await add(path, carol, 'Reply', top.id);
      await prisma.comment.updateMany({ where: { id: { in: [top.id, alone.id] } }, data: { status: 'HIDDEN' } });
      for (const viewer of [undefined, alice, carol]) expect((await threads(path, viewer)).map((c) => [c.id, c.body, c.author, c.status])).toEqual([[top.id, null, null, 'hidden']]);
      for (const viewer of [bob, admin]) expect((await threads(path, viewer)).map((c) => [c.id, c.body])).toEqual([[top.id, 'Top'], [alone.id, 'Alone']]);
      await prisma.comment.update({ where: { id: reply.id }, data: { status: 'REMOVED' } });
      expect(await threads(path)).toEqual([]);
      expect((await threads(path, carol)).map((c) => c.replies!.map((r) => [r.body, r.status]))).toEqual([[['Reply', 'removed']]]);
    });

    it('nothing can be read, written or liked on a hidden page; 30 comments per 10 minutes', async () => {
      const idea = await addIdea(app, alice, { status: 'HIDDEN' });
      for (const viewer of [undefined, bob]) await fails(404, 'IDEA_NOT_FOUND', 'get', `/ideas/${idea.id}/comments`, viewer);
      await fails(404, 'IDEA_NOT_FOUND', 'post', `/ideas/${idea.id}/comments`, bob, { body: 'x' });
      await fails(404, 'IDEA_NOT_FOUND', 'put', `/ideas/${idea.id}/like`, bob);
      const mind = await addMind(app, alice, { status: 'DELETED' });
      await fails(404, 'MIND_NOT_FOUND', 'put', `/minds/${mind.id}/like`, alice);
      await fails(404, 'MIND_NOT_FOUND', 'get', `/minds/${mind.id}/comments`, alice);

      const path = `/ideas/${(await addIdea(app, alice)).id}`;
      await fails(403, 'EMAIL_NOT_VERIFIED', 'post', `${path}/comments`, await addUser(app, 'Unverified', { verified: false }), { body: 'x' });
      await fails(400, 'VALIDATION_ERROR', 'post', `${path}/comments`, bob, { body: 'x'.repeat(2001) });
      for (let i = 0; i < 30; i++) await add(path, bob, `Comment ${i}`);
      await fails(429, 'RATE_LIMITED', 'post', `${path}/comments`, bob, { body: 'One too many' });
      expect(await count(path)).toBe(30);
    });
  });

  describe('likes and follows', () => {
    it('a like counts once, also when sent twice at the same moment', async () => {
      for (const path of [`/ideas/${(await addIdea(app, alice)).id}`, `/minds/${(await addMind(app, alice)).id}`]) {
        await Promise.all([1, 2, 3].map(() => ok('put', `${path}/like`, bob)));
        expect(await ok('put', `${path}/like`, bob)).toEqual({ liked: true, likeCount: 1 });
        expect(await ok('put', `${path}/like`, carol)).toEqual({ liked: true, likeCount: 2 });
        expect(await ok('get', path, bob)).toMatchObject({ likedByMe: true, likeCount: 2 });
        expect(await ok('get', path)).toMatchObject({ likedByMe: false });
        await Promise.all([1, 2, 3].map(() => ok('delete', `${path}/like`, bob)));
        expect(await ok('delete', `${path}/like`, bob)).toEqual({ liked: false, likeCount: 1 });
        await fails(401, 'UNAUTHENTICATED', 'put', `${path}/like`);
      }
    });

    it('follow and unfollow change both profiles; never yourself', async () => {
      expect(await ok('put', '/users/alice/follow', bob)).toEqual({ following: true, followers: 1 });
      expect(await ok('put', '/users/Alice/follow', bob)).toEqual({ following: true, followers: 1 });
      await ok('put', '/users/alice/follow', carol);
      await ok('put', '/users/carol/follow', bob);
      expect(await ok('get', '/users/alice', bob)).toMatchObject({ followers: 2, following: 0, followedByMe: true });
      expect(await ok('get', '/users/bob', alice)).toMatchObject({ followers: 0, following: 2, followedByMe: false });
      const people = async (path: string) => (await ok<{ items: object[] }>('get', path)).items;
      expect(await people('/users/alice/followers')).toEqual([{ username: 'carol', displayName: 'Carol', bio: null }, { username: 'bob', displayName: 'Bob', bio: null }]);
      const page = await ok<{ items: { username: string }[]; nextCursor: string }>('get', '/users/bob/following?limit=1');
      const rest = await ok<{ items: { username: string }[]; nextCursor: null }>('get', `/users/bob/following?limit=1&cursor=${page.nextCursor}`);
      expect([page.items[0].username, rest.items[0].username, rest.nextCursor]).toEqual(['carol', 'alice', null]);

      expect(await ok('delete', '/users/alice/follow', bob)).toEqual({ following: false, followers: 1 });
      expect(await ok('delete', '/users/alice/follow', bob)).toEqual({ following: false, followers: 1 });
      await fails(400, 'CANNOT_FOLLOW_SELF', 'put', '/users/bob/follow', bob);
      for (const path of ['/users/nobody/followers', '/users/nobody/following']) await fails(404, 'USER_NOT_FOUND', 'get', path);
      await fails(404, 'USER_NOT_FOUND', 'put', '/users/nobody/follow', bob);
    });

    it('120 reactions per minute and person', async () => {
      const path = `/minds/${(await addMind(app, alice)).id}/like`;
      for (let i = 0; i < 120; i++) await ok(i % 2 ? 'delete' : 'put', path, bob);
      await fails(429, 'RATE_LIMITED', 'put', path, bob);
      await fails(429, 'RATE_LIMITED', 'put', '/symbols/BTCUSDT/vote', bob, { side: 'bull' });
      await ok('put', path, carol);
    });
  });

  describe('votes', () => {
    it('one vote per person, coin and day; changing it does not add one', async () => {
      const day = new Date().toISOString().slice(0, 10);
      expect(await ok('get', '/symbols/BTCUSDT/votes')).toEqual({ day, bull: 0, bear: 0, myVote: null });
      expect(await ok('put', '/symbols/btcusdt/vote', alice, { side: 'bull' })).toEqual({ day, bull: 1, bear: 0, myVote: 'bull' });
      expect(await ok('put', '/symbols/BTCUSDT/vote', alice, { side: 'bear' })).toEqual({ day, bull: 0, bear: 1, myVote: 'bear' });
      expect(await ok('put', '/symbols/BTCUSDT/vote', bob, { side: 'bull' })).toEqual({ day, bull: 1, bear: 1, myVote: 'bull' });
      expect(await ok('get', '/symbols/ETHUSDT/votes', alice)).toEqual({ day, bull: 0, bear: 0, myVote: null });
      expect(await ok('delete', '/symbols/BTCUSDT/vote', alice)).toEqual({ day, bull: 1, bear: 0, myVote: null });
      expect(await ok('delete', '/symbols/BTCUSDT/vote', alice)).toEqual({ day, bull: 1, bear: 0, myVote: null });
      await fails(400, 'VALIDATION_ERROR', 'put', '/symbols/BTCUSDT/vote', alice, { side: 'up' });
      await fails(401, 'UNAUTHENTICATED', 'put', '/symbols/BTCUSDT/vote', undefined, { side: 'bull' });
      await fails(404, 'SYMBOL_NOT_FOUND', 'get', '/symbols/NOPEUSDT/votes');
    });

    it('a new UTC day starts empty', async () => {
      const service = app.get(ReactionsService) as unknown as { now: () => Date };
      const real = service.now;
      try {
        service.now = () => new Date('2026-12-04T23:59:59.999Z');
        expect(await ok('put', '/symbols/BTCUSDT/vote', alice, { side: 'bull' })).toMatchObject({ day: '2026-12-04', bull: 1 });
        service.now = () => new Date('2026-12-05T00:00:00.000Z');
        expect(await ok('get', '/symbols/BTCUSDT/votes', alice)).toEqual({ day: '2026-12-05', bull: 0, bear: 0, myVote: null });
        expect(await ok('put', '/symbols/BTCUSDT/vote', alice, { side: 'bear' })).toMatchObject({ bull: 0, bear: 1 });
        service.now = () => new Date('2026-12-04T12:00:00.000Z');
        expect(await ok('get', '/symbols/BTCUSDT/votes', alice)).toMatchObject({ bull: 1, bear: 0, myVote: 'bull' });
      } finally {
        service.now = real;
      }
    });
  });

  it('search: published ideas by a part of the title, people by the start of a name; wildcards are plain text', async () => {
    const old = new Date(Date.now() - 3_600_000);
    const first = await addIdea(app, alice, { title: 'Phá vỡ 100% kháng cự', createdAt: old });
    const second = await addIdea(app, bob, { title: 'Chờ phá vỡ vùng giá' });
    for (const status of ['HIDDEN', 'REMOVED', 'DELETED'] as const) await addIdea(app, alice, { title: 'Phá vỡ nhưng không công khai', status });
    const search = (q: string, as?: TestUser) => ok<{ ideas: { id: number }[]; users: object[] }>('get', `/community/search?q=${encodeURIComponent(q)}`, as);
    for (const viewer of [undefined, alice, admin]) expect((await search('PHÁ VỠ', viewer)).ideas.map((i) => i.id)).toEqual([second.id, first.id]);
    expect((await search('0%')).ideas.map((i) => i.id)).toEqual([first.id]);
    expect(await search('%%')).toEqual({ ideas: [], users: [] });
    expect((await search('__')).users).toEqual([]);

    expect((await search('AL')).users).toEqual([{ username: 'alice', displayName: 'Alice', bio: null }]);
    expect((await search('lice')).users).toEqual([]);
    await prisma.user.update({ where: { id: carol.id }, data: { displayName: 'Trần Ngọc' } });
    expect((await search('trần')).users).toEqual([{ username: 'carol', displayName: 'Trần Ngọc', bio: null }]);

    for (let i = 0; i < 6; i++) await addIdea(app, carol, { title: `Seven of these ${i}` });
    expect((await search('seven of')).ideas).toHaveLength(5);
    for (const q of ['', 'a', ' a ', 'x'.repeat(51)]) await fails(400, 'VALIDATION_ERROR', 'get', `/community/search?q=${encodeURIComponent(q)}`);
  });

  it('deleting a user deletes everything they made, and nothing of others', async () => {
    const [idea, mind] = [await addIdea(app, alice), await addMind(app, bob)];
    const comment = await ok<Comment>('post', `/minds/${mind.id}/comments`, alice, { body: 'Mine' });
    await ok('post', `/minds/${mind.id}/comments`, carol, { body: 'An answer', parentId: comment.id });
    await ok('post', `/ideas/${idea.id}/comments`, bob, { body: 'On her idea' });
    await ok('put', `/minds/${mind.id}/like`, alice);
    await ok('put', '/users/bob/follow', alice);
    await ok('put', '/users/alice/follow', bob);
    await ok('put', '/symbols/BTCUSDT/vote', alice, { side: 'bull' });
    await prisma.report.create({ data: { reporterId: alice.id, mindId: mind.id, reason: 'SPAM' } });
    await prisma.ideaImage.create({ data: { ideaId: idea.id, mime: 'image/png', width: 800, height: 600, bytes: new Uint8Array(1), sha256: 'a'.repeat(64) } });
    await prisma.user.delete({ where: { id: alice.id } });
    const left = await Promise.all([prisma.idea.count(), prisma.ideaImage.count(), prisma.comment.count(), prisma.like.count(), prisma.follow.count(), prisma.communityVote.count(), prisma.report.count()]);
    expect(left).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(await prisma.mind.count()).toBe(1);
  });
});
