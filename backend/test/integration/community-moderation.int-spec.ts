import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createTestApp } from '../helpers/app';
import { addIdea, addMind, addUser, type TestUser } from '../helpers/community';

type Type = 'idea' | 'mind' | 'comment';
type Item = { targetType: Type; id: number; status: string; hiddenBy: string | null; reports: object };

describe('reports and the admin queue (real test DB)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let author: TestUser;
  let admin: TestUser;
  let readers: TestUser[];
  const http = () => request(app.getHttpServer());
  const report = (as: TestUser | null, targetType: string, targetId: number, over: object = {}) =>
    http()
      .post('/api/v1/reports')
      .set(as?.auth ?? {})
      .send({ targetType, targetId, reason: 'spam', ...over });
  const decide = (as: TestUser, type: string, id: number, action: string) => http().post(`/api/v1/admin/moderation/${type}/${id}`).set(as.auth).send({ action });
  const queue = async (query = '') => (await http().get(`/api/v1/admin/moderation${query}`).set(admin.auth).expect(200)).body.data as { items: Item[]; nextCursor: string | null };
  const addComment = (ideaId: number, body = 'Một bình luận') => prisma.$transaction(async (tx) => {
    await tx.idea.update({ where: { id: ideaId }, data: { commentCount: { increment: 1 } } });
    return tx.comment.create({ data: { authorId: author.id, ideaId, body, contentHash: 'x'.repeat(64) } });
  }); // prettier-ignore

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await http().post('/api/v1/test/reset').expect(201);
    author = await addUser(app, 'Author');
    admin = await addUser(app, 'Boss', { role: 'admin' });
    readers = await Promise.all(['R_one', 'R_two', 'R_three', 'R_four'].map((n) => addUser(app, n)));
  });
  afterAll(async () => {
    await app.close();
  });

  it('refuses what is not a report: guest, unverified, own content, missing or hidden items, bad input', async () => {
    const mind = await addMind(app, author);
    const hidden = await addMind(app, author, { status: 'HIDDEN' });
    const codeOf = async (r: request.Test) => ((await r).body as { error: { code: string } }).error.code;
    expect(await codeOf(report(null, 'mind', mind.id))).toBe('UNAUTHENTICATED');
    expect(await codeOf(report(await addUser(app, 'Fresh', { verified: false }), 'mind', mind.id))).toBe('EMAIL_NOT_VERIFIED');
    expect(await codeOf(report(author, 'mind', mind.id))).toBe('FORBIDDEN');
    for (const [type, id, code] of [['mind', hidden.id, 'MIND_NOT_FOUND'], ['idea', 999, 'IDEA_NOT_FOUND'], ['comment', 999, 'COMMENT_NOT_FOUND']] as const) expect(await codeOf(report(readers[0]!, type, id))).toBe(code); // prettier-ignore
    for (const over of [{ reason: 'boring' }, { targetType: 'user' }, { targetId: 0 }, { targetId: '1' }, { targetId: 1e12 }, { note: 'x'.repeat(301) }, { extra: 1 }]) expect(await codeOf(report(readers[0]!, 'mind', mind.id, over))).toBe('VALIDATION_ERROR');
    expect(await prisma.report.count()).toBe(0);
  });

  it.each(['idea', 'mind', 'comment'] as const)('three reports of different people hide an %s; a repeated one counts once', async (type) => {
    const idea = await addIdea(app, author);
    const id = type === 'idea' ? idea.id : type === 'mind' ? (await addMind(app, author)).id : (await addComment(idea.id)).id;
    const model = { idea: prisma.idea, mind: prisma.mind, comment: prisma.comment }[type] as typeof prisma.mind;
    const row = () => model.findUniqueOrThrow({ where: { id }, select: { status: true, hiddenBy: true } });
    await report(readers[0]!, type, id, { note: '  Quảng cáo  ' }).expect(201, { success: true, data: { reported: true } });
    await report(readers[0]!, type, id, { reason: 'scam' }).expect(200, { success: true, data: { reported: true } });
    await report(readers[1]!, type, id, { note: '   ' }).expect(201);
    expect(await row()).toEqual({ status: 'PUBLISHED', hiddenBy: null });
    expect(await prisma.report.findMany({ orderBy: { id: 'asc' }, select: { reason: true, note: true } })).toEqual([{ reason: 'SPAM', note: 'Quảng cáo' }, { reason: 'SPAM', note: null }]); // prettier-ignore
    await report(readers[2]!, type, id, { reason: 'scam' }).expect(201);
    expect(await row()).toEqual({ status: 'HIDDEN', hiddenBy: 'REPORTS' });
    await report(readers[3]!, type, id).expect(404);
    if (type === 'comment') expect((await prisma.idea.findUniqueOrThrow({ where: { id: idea.id } })).commentCount).toBe(0);
    expect((await queue()).items).toEqual([
      expect.objectContaining({ targetType: type, id, status: 'hidden', hiddenBy: 'reports', parent: type === 'comment' ? { type: 'idea', id: idea.id } : null, reports: { count: 3, reasons: [{ reason: 'spam', count: 2 }, { reason: 'scam', count: 1 }], notes: ['Quảng cáo'] } }),
    ]); // prettier-ignore
  });

  it('reports at the same moment hide the item exactly once and never lose one', async () => {
    const idea = await addIdea(app, author);
    const comment = await addComment(idea.id);
    const statuses = await Promise.all(readers.slice(0, 3).flatMap((r) => [report(r, 'comment', comment.id), report(r, 'comment', comment.id)]).map(async (r) => (await r).status)); // prettier-ignore
    expect(statuses.filter((s) => s === 201)).toHaveLength(3);
    expect(await prisma.report.count()).toBe(3);
    expect((await prisma.comment.findUniqueOrThrow({ where: { id: comment.id } })).status).toBe('HIDDEN');
    expect((await prisma.idea.findUniqueOrThrow({ where: { id: idea.id } })).commentCount).toBe(0);
  });

  it('only admins reach the queue', async () => {
    const mind = await addMind(app, author);
    await http().get('/api/v1/admin/moderation').expect(401);
    for (const as of [author, readers[0]!]) {
      expect((await http().get('/api/v1/admin/moderation').set(as.auth).expect(403)).body.error.code).toBe('FORBIDDEN');
      expect((await decide(as, 'mind', mind.id, 'remove').expect(403)).body.error.code).toBe('FORBIDDEN');
    }
    expect((await decide(admin, 'mind', 999, 'remove').expect(404)).body.error.code).toBe('MIND_NOT_FOUND');
    const deleted = await addIdea(app, author, { status: 'DELETED' });
    expect((await decide(admin, 'idea', deleted.id, 'restore').expect(404)).body.error.code).toBe('IDEA_NOT_FOUND');
    for (const [type, action] of [['user', 'remove'], ['mind', 'delete']] as const) await decide(admin, type, mind.id, action).expect(400); // prettier-ignore
  });

  it('the queue holds hidden, reported and AI-flagged items, newest first, across pages', async () => {
    const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 0, minute));
    const flag = (modStatus: 'REVIEW' | 'BLOCK' | 'ALLOW', reviewedAt: Date | null = null) => ({ data: { modStatus, modCategories: ['other'], reviewedAt } });
    const idea = await addIdea(app, author, { createdAt: at(1), status: 'HIDDEN' });
    const mind = await addMind(app, author, { createdAt: at(1) });
    await prisma.mind.update({ where: { id: mind.id }, ...flag('REVIEW') });
    const reported = await addMind(app, author, { createdAt: at(3) });
    await report(readers[0]!, 'mind', reported.id).expect(201);
    const comment = await addComment(idea.id);
    await prisma.comment.update({ where: { id: comment.id }, data: { createdAt: at(2), ...flag('BLOCK').data } });
    // Not waiting: allowed, decided, removed, deleted.
    const [allowed, decided] = [await addMind(app, author), await addMind(app, author)];
    await prisma.mind.update({ where: { id: allowed.id }, ...flag('ALLOW') });
    await prisma.mind.update({ where: { id: decided.id }, ...flag('REVIEW', new Date()) });
    await addMind(app, author, { status: 'REMOVED' });
    const deleted = await addMind(app, author, { status: 'DELETED' });
    await prisma.mind.update({ where: { id: deleted.id }, ...flag('BLOCK') });

    const seen: Item[] = [];
    let cursor: string | null = null;
    for (let page = 0; page === 0 || cursor; page++) {
      const { items, nextCursor }: Awaited<ReturnType<typeof queue>> = await queue(`?limit=1${cursor ? `&cursor=${cursor}` : ''}`);
      seen.push(...items);
      cursor = nextCursor;
      expect(page).toBeLessThan(5);
    }
    const order = [`mind:${reported.id}`, `comment:${comment.id}`, ...[{ kind: 0, key: `idea:${idea.id}`, id: idea.id }, { kind: 1, key: `mind:${mind.id}`, id: mind.id }].sort((a, b) => b.id - a.id || b.kind - a.kind).map((x) => x.key)]; // prettier-ignore
    expect(seen.map((i) => `${i.targetType}:${i.id}`)).toEqual(order);
    expect(JSON.stringify(seen)).not.toContain('@example.com');
    await http().get('/api/v1/admin/moderation?cursor=abc').set(admin.auth).expect(400);
  });

  it('restore and remove close the case; only a removal tells the author, without naming the admin', async () => {
    const idea = await addIdea(app, author, { title: 'Ý tưởng bị báo cáo' });
    const comment = await addComment(idea.id, 'Lời bình luận');
    for (const r of readers.slice(0, 3)) await report(r, 'comment', comment.id).expect(201);
    await decide(admin, 'comment', comment.id, 'restore').expect(200, { success: true, data: { status: 'published' } });
    const counts = async () => (await prisma.idea.findUniqueOrThrow({ where: { id: idea.id } })).commentCount;
    expect(await counts()).toBe(1);
    expect((await queue()).items).toEqual([]);
    // The old reports are closed: one more does not hide it again.
    await report(readers[3]!, 'comment', comment.id).expect(201);
    expect((await prisma.comment.findUniqueOrThrow({ where: { id: comment.id } })).status).toBe('PUBLISHED');
    const told = () => prisma.notification.findMany({ where: { userId: author.id } });
    expect(await told()).toEqual([]);

    await decide(admin, 'comment', comment.id, 'remove').expect(200, { success: true, data: { status: 'removed' } });
    await decide(admin, 'comment', comment.id, 'remove').expect(200);
    expect(await counts()).toBe(0);
    expect((await queue()).items).toEqual([]);
    const notes = await told();
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ userId: author.id, type: 'COMMUNITY_MODERATION', payload: { target: { type: 'idea', id: idea.id, title: 'Ý tưởng bị báo cáo', symbol: 'BTCUSDT', commentId: comment.id }, excerpt: 'Lời bình luận', status: 'removed' } });
    expect(notes[0]!.payload).not.toHaveProperty('actor');
  });

  it('20 reports a day; repeated ones are free', async () => {
    const minds = await Promise.all(Array.from({ length: 21 }, () => addMind(app, author)));
    for (const m of minds.slice(0, 20)) await report(readers[0]!, 'mind', m.id).expect(201);
    await report(readers[0]!, 'mind', minds[0]!.id).expect(200);
    const res = await report(readers[0]!, 'mind', minds[20]!.id).expect(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('the content, likes, follows, votes and reports of a deleted account go with it', async () => {
    const idea = await addIdea(app, author);
    const mind = await addMind(app, author);
    await addComment(idea.id);
    await report(readers[0]!, 'mind', mind.id).expect(201);
    await http().put('/api/v1/users/r_one/follow').set(author.auth).expect(200);
    const other = await addMind(app, readers[0]!);
    await http().put(`/api/v1/minds/${other.id}/like`).set(author.auth).expect(200);
    await prisma.communityVote.create({ data: { userId: author.id, symbol: 'BTCUSDT', day: new Date('2026-12-04'), side: 'BULL' } });
    await prisma.user.delete({ where: { id: author.id } });
    const left = await Promise.all([prisma.idea.count(), prisma.comment.count(), prisma.report.count(), prisma.like.count(), prisma.follow.count(), prisma.communityVote.count(), prisma.mind.count()]);
    expect(left).toEqual([0, 0, 0, 0, 0, 0, 1]);
  });
});
