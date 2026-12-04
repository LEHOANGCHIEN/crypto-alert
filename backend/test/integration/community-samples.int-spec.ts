import { INestApplication, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { CommunityNotifier } from '../../src/modules/community/community-notifier.service';
import { ModerationService } from '../../src/modules/community/moderation.service';
import { CommunitySamplesService, LOAD_TX_OPTIONS } from '../../src/modules/community-samples/community-samples.service';
import { SAMPLE_EMAIL_DOMAIN, SAMPLE_IDEAS, SAMPLE_MINDS, SAMPLE_USERS } from '../../src/modules/community-samples/samples.data';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createTestApp } from '../helpers/app';
import { addIdea, addUser, type TestUser } from '../helpers/community';

const SAMPLES = { email: { endsWith: `@${SAMPLE_EMAIL_DOMAIN}` } };

describe('community samples (real test DB)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let samples: CommunitySamplesService;
  let alice: TestUser;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    samples = app.get(CommunitySamplesService);
  });
  beforeEach(async () => {
    await http().post('/api/v1/test/reset').expect(201);
    alice = await addUser(app, 'Alice');
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => {
    await app.close();
  });

  /** Everything the samples own, by table. */
  const sampleRows = async () => {
    const authors = { author: SAMPLES };
    return {
      users: await prisma.user.count({ where: SAMPLES }),
      ideas: await prisma.idea.count({ where: authors }),
      images: await prisma.ideaImage.count({ where: { idea: authors } }),
      minds: await prisma.mind.count({ where: authors }),
      comments: await prisma.comment.count({ where: authors }),
      replies: await prisma.comment.count({ where: { ...authors, parentId: { not: null } } }),
      likes: await prisma.like.count({ where: { user: SAMPLES } }),
      follows: await prisma.follow.count({ where: { follower: SAMPLES } }),
      votes: await prisma.communityVote.count({ where: { user: SAMPLES } }),
    };
  };

  it('load: one set with the counts of the decision, consistent counters, published, reviewed, no notification, no AI', async () => {
    const notifier = app.get(CommunityNotifier);
    const methods = Object.getOwnPropertyNames(Object.getPrototypeOf(notifier)).filter((k) => k !== 'constructor' && typeof (notifier as unknown as Record<string, unknown>)[k] === 'function');
    expect(methods.length).toBeGreaterThan(3);
    const notifierCalls = methods.map((k) => jest.spyOn(notifier as unknown as Record<string, () => unknown>, k));
    const notificationsBefore = await prisma.notification.count();

    const started = Date.now();
    expect(await samples.load()).toEqual({ users: 5, ideas: 8, minds: 14, comments: 20 });
    expect(Date.now() - started).toBeLessThan(LOAD_TX_OPTIONS.timeout);
    expect(await samples.load()).toBeNull(); // idempotent
    const rows = await sampleRows();
    expect(rows).toMatchObject({ users: 5, ideas: 8, images: 8, minds: 14, comments: 20, replies: 5, follows: 7, votes: 11 });

    // Written directly: zero notification rows, the notifier (and through it every socket event) never called.
    expect(await prisma.notification.count()).toBe(notificationsBefore);
    for (const spy of notifierCalls) expect(spy).not.toHaveBeenCalled();

    // Published and reviewed: nothing is due for the AI moderation.
    for (const table of ['idea', 'mind', 'comment'] as const) {
      const items = (await (prisma[table] as unknown as { findMany: (a: object) => Promise<{ status: string; modStatus: string; modInputHash: string | null; contentHash: string; reviewedAt: Date | null }[]> }).findMany({
        where: { author: SAMPLES },
        select: { status: true, modStatus: true, modInputHash: true, contentHash: true, reviewedAt: true },
      })); // prettier-ignore
      for (const i of items) expect(i).toMatchObject({ status: 'PUBLISHED', modStatus: 'ALLOW', modInputHash: i.contentHash, reviewedAt: expect.any(Date) });
    }
    expect((await app.get(ModerationService).run()).requests).toBe(0);

    // Counters match the rows; comments come after their target, replies after their parent.
    const ideas = await prisma.idea.findMany({ where: { author: SAMPLES }, select: { id: true, body: true, likeCount: true, commentCount: true, createdAt: true, _count: { select: { likes: true, comments: true } } } });
    for (const i of ideas) expect([i.likeCount, i.commentCount]).toEqual([i._count.likes, i._count.comments]);
    expect(ideas.filter((i) => i.body === '')).toHaveLength(2);
    const minds = await prisma.mind.findMany({ where: { author: SAMPLES }, select: { likeCount: true, commentCount: true, _count: { select: { likes: true, comments: true } } } });
    for (const m of minds) expect([m.likeCount, m.commentCount]).toEqual([m._count.likes, m._count.comments]);
    const comments = await prisma.comment.findMany({ where: { author: SAMPLES }, select: { createdAt: true, idea: { select: { createdAt: true } }, mind: { select: { createdAt: true } }, parent: { select: { createdAt: true } } } });
    for (const c of comments) {
      expect(c.createdAt.getTime()).toBeGreaterThan((c.idea ?? c.mind)!.createdAt.getTime());
      if (c.parent) expect(c.createdAt.getTime()).toBeGreaterThan(c.parent.createdAt.getTime());
    }
    // Spread over the 5 days before the load; nobody can log in as a sample user.
    const oldest = await prisma.idea.findFirst({ where: { author: SAMPLES }, orderBy: { createdAt: 'asc' }, select: { createdAt: true } });
    expect(started - oldest!.createdAt.getTime()).toBeLessThanOrEqual(5 * 86_400_000);
    expect(await prisma.user.count({ where: { ...SAMPLES, OR: [{ passwordHash: { not: null } }, { identities: { some: {} } }] } })).toBe(0);
    expect(await prisma.user.count({ where: { ...SAMPLES, bio: { endsWith: ' · Tài khoản minh hoạ của đồ án' } } })).toBe(SAMPLE_USERS.length);

    // The public API shows them like any other content.
    const feed = (await http().get('/api/v1/ideas?limit=50').expect(200)).body.data.items as { id: number }[];
    expect(feed).toHaveLength(SAMPLE_IDEAS.length);
    const image = await http().get(`/api/v1/ideas/${feed[0]!.id}/image`).expect(200);
    expect(image.headers['content-type']).toBe('image/webp');
    expect((await http().get('/api/v1/minds?limit=50').expect(200)).body.data.items).toHaveLength(SAMPLE_MINDS.length);
  });

  it('remove: every sample row goes, real users keep their own rows (their like on a sample idea goes with it)', async () => {
    const ownIdea = await addIdea(app, alice, { title: 'Ý tưởng của Alice vẫn còn' });
    await samples.load();
    const sampleIdea = await prisma.idea.findFirstOrThrow({ where: { author: SAMPLES }, select: { id: true } });
    await prisma.like.create({ data: { userId: alice.id, ideaId: sampleIdea.id } });
    await prisma.follow.create({ data: { followerId: alice.id, followeeId: (await prisma.user.findFirstOrThrow({ where: SAMPLES })).id } });

    expect(await samples.remove()).toBe(5);
    expect(await sampleRows()).toEqual({ users: 0, ideas: 0, images: 0, minds: 0, comments: 0, replies: 0, likes: 0, follows: 0, votes: 0 });
    expect(await prisma.like.count({ where: { userId: alice.id } })).toBe(0);
    expect(await prisma.follow.count({ where: { followerId: alice.id } })).toBe(0);
    expect(await prisma.user.count({ where: { id: alice.id } })).toBe(1);
    expect(await prisma.idea.findUnique({ where: { id: ownIdea.id }, select: { title: true, likeCount: true } })).toEqual({ title: 'Ý tưởng của Alice vẫn còn', likeCount: 0 });
    expect(await samples.remove()).toBe(0);
  });

  it('off does nothing; run() logs the counts; a failing load never fails the start', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    await samples.run('off');
    expect(await prisma.user.count({ where: SAMPLES })).toBe(0);
    await samples.run('load');
    expect(log).toHaveBeenCalledWith('{"communitySamples":"load","users":5,"ideas":8,"minds":14,"comments":20}');
    await samples.run('load');
    expect(log).toHaveBeenCalledWith('community samples: already present');
    await samples.run('remove');
    expect(log).toHaveBeenCalledWith('{"communitySamples":"remove","users":5}');

    // start(): returns at once, a rejected load is logged with a code only and the app keeps answering.
    jest.spyOn(app.get(ConfigService), 'get').mockImplementation(((key: string) => (key === 'COMMUNITY_SAMPLES' ? 'load' : undefined)) as never);
    jest.spyOn(samples, 'load').mockRejectedValue(new Error('SIMULATED_FAILURE'));
    expect(samples.start()).toBeUndefined();
    await new Promise((r) => setImmediate(r));
    expect(error).toHaveBeenCalledWith('{"communitySamples":"load","error":"SIMULATED_FAILURE"}');
    jest.restoreAllMocks();
    await http().get('/api/v1/health').expect(200);
  });
});
