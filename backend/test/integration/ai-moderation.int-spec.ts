import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { LLM_PROVIDER } from '../../src/modules/ai/llm-provider.interface';
import type { MockLlmProvider } from '../../src/modules/ai/mock-llm.provider';
import { ModerationService } from '../../src/modules/community/moderation.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createTestApp } from '../helpers/app';
import { addIdea, addMind, addUser, BODY, type TestUser } from '../helpers/community';

describe('AI moderation (real test DB, mock provider)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let moderation: ModerationService;
  let llm: MockLlmProvider;
  let author: TestUser;
  let admin: TestUser;
  const http = () => request(app.getHttpServer());
  const requests = () => llm.calls().counts.moderate;
  const sent = () => llm.calls().payloads.filter((p) => p.task === 'moderate').map((p) => JSON.parse(p.input) as { id: number; text: string }[]); // prettier-ignore
  const mind = (id: number) => prisma.mind.findUniqueOrThrow({ where: { id } });
  const minute = (n: number) => new Date(Date.UTC(2026, 11, 1, 0, n));
  const none = { allow: 0, review: 0, block: 0, failed: 0, requests: 0, stoppedBy: null };

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    moderation = app.get(ModerationService);
    llm = app.get(LLM_PROVIDER);
  });
  beforeEach(async () => {
    await http().post('/api/v1/test/reset').expect(201);
    author = await addUser(app, 'Author');
    admin = await addUser(app, 'Boss', { role: 'admin' });
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => {
    await app.close();
  });

  it('reads the oldest 30 texts of all kinds in batches of 10, each once, and sends nothing else', async () => {
    expect(await moderation.hasWork()).toBe(false);
    const idea = await addIdea(app, author, { title: 'Tiêu đề của ý tưởng', createdAt: minute(0) });
    const comment = await prisma.comment.create({ data: { authorId: author.id, ideaId: idea.id, body: 'Lời bình luận', contentHash: 'c'.repeat(64), createdAt: minute(1) } });
    for (let i = 0; i < 30; i++) await addMind(app, author, { body: `Suy nghĩ ${i}`, createdAt: minute(2 + i) });
    await addMind(app, author, { body: 'Đã xoá', status: 'DELETED', createdAt: minute(0) });
    expect(await moderation.run()).toEqual({ ...none, allow: 30, requests: 3 });
    expect(sent().map((b) => b.length)).toEqual([10, 10, 10]);
    expect(sent()[0]!.slice(0, 3)).toEqual([{ id: 1, text: `Tiêu đề của ý tưởng\n${BODY}` }, { id: 2, text: 'Lời bình luận' }, { id: 3, text: 'Suy nghĩ 0' }]); // prettier-ignore
    expect(await prisma.comment.findUniqueOrThrow({ where: { id: comment.id } })).toMatchObject({ modStatus: 'ALLOW', modInputHash: 'c'.repeat(64), modAttempts: 0, status: 'PUBLISHED', modAt: expect.any(Date) });
    expect(await moderation.run()).toEqual({ ...none, allow: 2, requests: 1 });
    expect(await moderation.hasWork()).toBe(false);
    expect(await moderation.run()).toEqual(none);
    expect(requests()).toBe(4);
    expect(await prisma.notification.count({ where: { userId: author.id } })).toBe(0);
  });

  it('block hides and tells the author once; review only marks; a comment leaves the counter', async () => {
    const idea = await addIdea(app, author);
    await prisma.idea.update({ where: { id: idea.id }, data: { commentCount: 1 } });
    const comment = await prisma.comment.create({ data: { authorId: author.id, ideaId: idea.id, body: 'Mua ngay [[block]]', contentHash: 'c'.repeat(64) } });
    const review = await addMind(app, author, { body: '[[review]]' });
    expect(await moderation.run()).toEqual({ ...none, allow: 1, review: 1, block: 1, requests: 1 });
    expect(await prisma.comment.findUniqueOrThrow({ where: { id: comment.id } })).toMatchObject({ status: 'HIDDEN', hiddenBy: 'AI', modStatus: 'BLOCK', modCategories: ['spam'] });
    expect((await prisma.idea.findUniqueOrThrow({ where: { id: idea.id } })).commentCount).toBe(0);
    expect(await mind(review.id)).toMatchObject({ status: 'PUBLISHED', hiddenBy: null, modStatus: 'REVIEW', modCategories: ['other'] });
    const notes = await prisma.notification.findMany({ where: { userId: author.id } });
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ type: 'COMMUNITY_MODERATION', payload: { target: { type: 'idea', id: idea.id, commentId: comment.id }, excerpt: 'Mua ngay [[block]]', status: 'hidden' } });
  });

  it('an edit is read again and never shows a hidden item by itself; an admin decision counts for that text', async () => {
    const m = await addMind(app, author, { body: 'Một [[block]]' });
    await moderation.run();
    const edit = (body: string) => http().patch(`/api/v1/minds/${m.id}`).set(author.auth).send({ body }).expect(200);
    await edit('Đã sửa lại');
    await moderation.run();
    expect(await mind(m.id)).toMatchObject({ status: 'HIDDEN', hiddenBy: 'AI', modStatus: 'ALLOW', modCategories: [] });
    await edit('Đã sửa lại'); // the same text
    expect(await moderation.hasWork()).toBe(false);
    await edit('Lại là [[block]]');
    await http().post(`/api/v1/admin/moderation/mind/${m.id}`).set(admin.auth).send({ action: 'restore' }).expect(200);
    expect(await moderation.run()).toEqual(none);
    expect((await mind(m.id)).status).toBe('PUBLISHED');
    // Removed by an admin stays removed, whatever the AI thinks of the next text.
    await http().post(`/api/v1/admin/moderation/mind/${m.id}`).set(admin.auth).send({ action: 'remove' }).expect(200);
    await edit('Lần nữa [[block]]');
    expect(await moderation.run()).toEqual({ ...none, block: 1, requests: 1 });
    expect(await mind(m.id)).toMatchObject({ status: 'REMOVED', hiddenBy: 'ADMIN', modStatus: 'BLOCK' });
  });

  it('writes nothing when the text, the status or the decision changed while the AI was reading', async () => {
    const [edited, deleted, decided] = await Promise.all(['a', 'b', 'c'].map((x) => addMind(app, author, { body: `${x} [[block]]` })));
    const real = llm.generateJson.bind(llm);
    jest.spyOn(llm, 'generateJson').mockImplementationOnce(async (req) => {
      const answer = await real(req);
      await http().patch(`/api/v1/minds/${edited!.id}`).set(author.auth).send({ body: 'Nội dung mới' }).expect(200);
      await http().delete(`/api/v1/minds/${deleted!.id}`).set(author.auth).expect(200);
      await http().post(`/api/v1/admin/moderation/mind/${decided!.id}`).set(admin.auth).send({ action: 'restore' }).expect(200);
      return answer as never;
    });
    await moderation.run();
    expect(await mind(edited!.id)).toMatchObject({ status: 'PUBLISHED', modStatus: 'PENDING', modInputHash: null });
    expect(await mind(deleted!.id)).toMatchObject({ status: 'DELETED', modStatus: 'PENDING' });
    expect(await mind(decided!.id)).toMatchObject({ status: 'PUBLISHED', modStatus: 'PENDING' });
    expect(await prisma.notification.count({ where: { userId: author.id } })).toBe(0);
    expect(await moderation.run()).toEqual({ ...none, allow: 1, requests: 1 });
  });

  it('an unusable answer costs an attempt, then each text is sent alone, then it is skipped; an edit starts again', async () => {
    const [a, b] = [await addMind(app, author, { body: 'Một' }), await addMind(app, author, { body: 'Hai' })];
    llm.failNext('moderate', 4, 'invalid-json');
    expect(await moderation.run()).toEqual({ ...none, failed: 2, requests: 1 });
    expect(await moderation.run()).toEqual({ ...none, failed: 2, requests: 2 });
    expect(await mind(a.id)).toMatchObject({ modStatus: 'PENDING', modAttempts: 2 });
    llm.failNext('moderate', 1, 'too-long'); // a well-formed answer with an unknown verdict
    expect(await moderation.run()).toEqual({ ...none, failed: 1, allow: 1, requests: 2 });
    expect(await mind(a.id)).toMatchObject({ status: 'PUBLISHED', modStatus: 'SKIPPED', modAttempts: 3 });
    expect((await mind(b.id)).modStatus).toBe('ALLOW');
    expect(await moderation.hasWork()).toBe(false);
    await http().patch(`/api/v1/minds/${a.id}`).set(author.auth).send({ body: 'Một, đã sửa' }).expect(200);
    expect(await moderation.run()).toEqual({ ...none, allow: 1, requests: 1 });
  });

  it('an outage or a used-up budget ends the run without an attempt; off or budget 0 does nothing', async () => {
    const m = await addMind(app, author, { body: '[[block]]' });
    llm.failNext('moderate', 1, 'rate-limit');
    expect(await moderation.run()).toEqual({ ...none, stoppedBy: 'HTTP_429' });
    const budget = (limit: number) => http().post('/api/v1/test/ai/budget').send({ key: 'llm:moderate', limit }).expect(201);
    await budget(1); // used by the request above
    expect((await moderation.run()).stoppedBy).not.toBeNull();
    await budget(0);
    expect(await moderation.hasWork()).toBe(false);
    expect(await moderation.run()).toEqual(none);
    await budget(100);
    llm.setEnabled(false);
    expect(await moderation.hasWork()).toBe(false);
    expect(await moderation.run()).toEqual(none);
    expect(requests()).toBe(1);
    expect(await mind(m.id)).toMatchObject({ status: 'PUBLISHED', modStatus: 'PENDING', modAttempts: 0 });
  });
});
