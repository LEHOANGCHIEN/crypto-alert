import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../../src/prisma/prisma.service';
import { alertFlow, listen } from '../helpers/alert-flow';
import { createTestApp } from '../helpers/app';
import { addIdea, addMind, addUser, ideaData, postIdea, type TestUser } from '../helpers/community';

type Payload = { actor?: object; target?: { type: string; id: number; title?: string; symbol: string; commentId?: number }; excerpt?: string; status?: string };
type Item = { id: number; type: string; payload: Payload; readAt: string | null };

describe('community notifications (real test DB)', () => {
  let app: INestApplication;
  let url: string;
  let prisma: PrismaService;
  let alice: TestUser;
  let bob: TestUser;
  let carol: TestUser;
  let admin: TestUser;
  const f = alertFlow(
    () => app,
    () => url,
  );
  const BOB = { username: 'bob', displayName: 'Bob' };
  const call = async <T>(method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, as: TestUser, body?: object): Promise<T> => {
    const res = await f.http()[method](`/api/v1${path}`).set(as.auth).send(body);
    if (res.status >= 300) throw new Error(`${method} ${path} → ${res.status} ${res.text}`);
    return res.body.data as T;
  };
  const inbox = async (as: TestUser): Promise<Item[]> => (await call<{ items: Item[] }>('get', '/notifications', as)).items;
  const types = async (as: TestUser) => (await inbox(as)).map((n) => n.type);
  const comment = (path: string, as: TestUser, body: string, parentId?: number) => call<{ id: number }>('post', `${path}/comments`, as, { body, parentId });
  const until = async (done: () => Promise<boolean>) => {
    for (let i = 0; i < 100; i++) {
      if (await done()) return;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error('not reached within 2 s');
  };

  beforeAll(async () => {
    app = await createTestApp();
    url = await listen(app);
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await f.http().post('/api/v1/test/reset').expect(201);
    [alice, bob, carol] = [await addUser(app, 'Alice'), await addUser(app, 'Bob'), await addUser(app, 'Carol')];
    admin = await addUser(app, 'Root_Admin', { role: 'admin' });
  });
  afterEach(() => f.closeSockets());
  afterAll(async () => {
    await app.close();
  });

  it('a comment tells the author of the post, live; the payload has no ids or emails of people', async () => {
    const idea = await addIdea(app, alice, { title: 'BTC chờ phá vỡ' });
    const tab = await f.socketFor(alice.auth.Authorization.slice(7));
    const event = tab.nextNew();
    const c = await comment(`/ideas/${idea.id}`, bob, `Đồng ý\nvới bạn ${'x'.repeat(100)}`);
    const payload = { actor: BOB, target: { type: 'idea', id: idea.id, title: 'BTC chờ phá vỡ', symbol: 'BTCUSDT', commentId: c.id }, excerpt: `Đồng ý với bạn ${'x'.repeat(64)}…` };
    const { notification, unreadCount } = await event;
    expect(notification).toEqual({ id: expect.any(Number), type: 'COMMUNITY_COMMENT', payload, readAt: null, createdAt: expect.any(String) });
    expect(unreadCount).toBe(1);
    expect(await inbox(alice)).toEqual([notification]);
    expect(Array.from(payload.excerpt)).toHaveLength(80);
  });

  it('a reply tells the author of the top-level comment and the author of the post, each once and never oneself', async () => {
    const mind = await addMind(app, alice);
    const path = `/minds/${mind.id}`;
    const top = await comment(path, bob, 'Câu hỏi');
    expect(await types(alice)).toEqual(['COMMUNITY_COMMENT']);
    const reply = await comment(path, carol, 'Trả lời', top.id);
    expect((await inbox(bob))[0]).toMatchObject({ type: 'COMMUNITY_REPLY', payload: { target: { type: 'mind', id: mind.id, commentId: reply.id }, excerpt: 'Trả lời' } });
    expect((await inbox(bob))[0]!.payload.target).not.toHaveProperty('title');
    expect(await types(alice)).toEqual(['COMMUNITY_COMMENT', 'COMMUNITY_COMMENT']);
    // Answering a reply belongs to the top-level comment: Bob is told, Carol is not.
    await comment(path, alice, 'Cảm ơn', reply.id);
    expect(await types(bob)).toEqual(['COMMUNITY_REPLY', 'COMMUNITY_REPLY']);
    expect(await types(carol)).toEqual([]);
    expect(await types(alice)).toHaveLength(2);
    // Bob answers himself: only Alice is told. Alice comments on and answers herself: nobody is.
    await comment(path, bob, 'Tôi nói thêm', top.id);
    expect(await types(bob)).toHaveLength(2);
    expect(await types(alice)).toHaveLength(3);
    const own = await comment(path, alice, 'Của tôi');
    await comment(path, alice, 'Vẫn của tôi', own.id);
    expect(await types(alice)).toHaveLength(3);
    // Bob answers the post author's own comment: one notification, not two.
    await comment(path, bob, 'Đáp lại', own.id);
    expect((await types(alice)).filter((t) => t === 'COMMUNITY_REPLY')).toHaveLength(1);
    expect(await types(alice)).toHaveLength(4);
  });

  it('like and follow tell once per person, also after undoing and at the same moment; one event per written row', async () => {
    const [idea, mind] = [await addIdea(app, alice), await addMind(app, alice, { body: 'Một suy nghĩ' })];
    const tab = await f.socketFor(alice.auth.Authorization.slice(7));
    for (let i = 0; i < 2; i++) {
      await Promise.all([call('put', `/ideas/${idea.id}/like`, bob), call('put', `/ideas/${idea.id}/like`, bob)]);
      await call('delete', `/ideas/${idea.id}/like`, bob);
      await call('put', '/users/alice/follow', bob);
      await call('delete', '/users/alice/follow', bob);
    }
    await call('put', `/minds/${mind.id}/like`, bob);
    await call('put', `/ideas/${idea.id}/like`, alice);
    await call('put', `/ideas/${idea.id}/like`, carol);
    const items = await inbox(alice);
    expect(items.map((n) => n.type)).toEqual(['COMMUNITY_LIKE', 'COMMUNITY_LIKE', 'COMMUNITY_FOLLOW', 'COMMUNITY_LIKE']);
    expect(items[1]!.payload).toEqual({ actor: BOB, target: { type: 'mind', id: mind.id, symbol: 'BTCUSDT' }, excerpt: 'Một suy nghĩ' });
    expect(items[2]!.payload).toEqual({ actor: BOB });
    expect(items[3]!.payload).toEqual({ actor: BOB, target: { type: 'idea', id: idea.id, title: idea.title, symbol: 'BTCUSDT' } });
    await until(async () => tab.received.new.length >= 4);
    expect(tab.received.new.map((e) => e.notification.id).sort((a, b) => a - b)).toEqual(items.map((n) => n.id).reverse());
  });

  it('a new idea tells the followers of its author, at most the 1000 newest', async () => {
    await call('put', '/users/alice/follow', carol);
    await prisma.user.createMany({ data: Array.from({ length: 1000 }, (_, i) => ({ email: `f${i}@example.com`, username: `f_${i}`, displayName: `F ${i}` })) });
    const extra = await prisma.user.findMany({ where: { username: { startsWith: 'f_' } }, select: { id: true } });
    const later = new Date(Date.now() + 60_000);
    await prisma.follow.createMany({ data: extra.map((u) => ({ followerId: u.id, followeeId: alice.id, createdAt: later })) });
    const res = await postIdea(app, alice, ideaData({ title: 'Ý tưởng mới của Alice' })).expect(201);
    const id = res.body.data.id as number;
    const told = () => prisma.notification.count({ where: { type: 'COMMUNITY_NEW_IDEA' } });
    await until(async () => (await told()) > 0); // one statement writes them all
    expect(await told()).toBe(1000);
    expect(await types(carol)).toEqual([]); // the oldest follower is number 1001
    const row = await prisma.notification.findFirstOrThrow({ where: { type: 'COMMUNITY_NEW_IDEA' } });
    expect(row.payload).toEqual({ actor: { username: 'alice', displayName: 'Alice' }, target: { type: 'idea', id, title: 'Ý tưởng mới của Alice', symbol: 'BTCUSDT' } });
    expect(await types(alice)).toEqual(['COMMUNITY_FOLLOW']);
  });

  it('nobody is told about a post they cannot open', async () => {
    const mind = await addMind(app, alice, { status: 'PUBLISHED' });
    const top = await comment(`/minds/${mind.id}`, bob, 'Trước khi bị ẩn');
    await prisma.mind.update({ where: { id: mind.id }, data: { status: 'HIDDEN' } });
    await comment(`/minds/${mind.id}`, admin, 'Ghi chú của quản trị viên', top.id);
    expect(await types(bob)).toEqual([]);
    expect(await types(alice)).toEqual(['COMMUNITY_COMMENT', 'COMMUNITY_COMMENT']);
  });

  it('text that is deleted also leaves the notifications of other people', async () => {
    await call('put', '/users/alice/follow', carol);
    const id = (await postIdea(app, alice, ideaData({ title: 'Tiêu đề sẽ bị xoá' })).expect(201)).body.data.id as number;
    await until(async () => (await types(carol)).length === 1);
    const top = await comment(`/ideas/${id}`, bob, 'Câu hỏi');
    const reply = await comment(`/ideas/${id}`, carol, 'Lời nói sẽ bị xoá', top.id);
    await call('delete', `/comments/${reply.id}`, carol);
    expect((await inbox(bob))[0]!.payload).toEqual({ actor: { username: 'carol', displayName: 'Carol' }, target: { type: 'idea', id, title: 'Tiêu đề sẽ bị xoá', symbol: 'BTCUSDT', commentId: reply.id } });
    expect((await inbox(alice)).map((n) => n.payload.excerpt)).toEqual([undefined, 'Câu hỏi', undefined]);
    await call('delete', `/ideas/${id}`, alice);
    for (const person of [bob, carol]) expect(JSON.stringify(await inbox(person))).not.toContain('Tiêu đề');
    expect((await inbox(carol))[0]!.payload.target).toEqual({ type: 'idea', id, symbol: 'BTCUSDT' });
    expect(JSON.stringify(await inbox(alice))).toContain('Tiêu đề'); // her own text stays with her
  });
});
