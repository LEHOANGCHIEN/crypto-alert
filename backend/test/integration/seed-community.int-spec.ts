import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { parseChartState, type ChartInterval } from '../../src/modules/community/chart-state';
import { ModerationService } from '../../src/modules/community/moderation.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { COMMUNITY_EMAILS, isLocalDatabase, seedCommunity } from '../../src/seed/seed-community';
import { DEMO_EMAIL, DEMO_PASSWORD, seedDemo } from '../../src/seed/seed-demo';
import { createTestApp } from '../helpers/app';

describe('local community seed (real test DB)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    await http().post('/api/v1/test/reset').expect(201);
  });
  afterAll(async () => {
    await http().post('/api/v1/test/reset').expect(201);
    await app.close();
  });

  it('creates everything once, with the counters, snapshots and chart states the app itself would write', async () => {
    expect(await prisma.idea.count()).toBe(0); // `/test/reset` never creates it
    expect(await seedCommunity(prisma)).toBe(true);
    const dump = async () => JSON.stringify(await Promise.all([prisma.user.findMany({ orderBy: { id: 'asc' }, where: { email: { not: DEMO_EMAIL } } }), prisma.idea.findMany({ orderBy: { id: 'asc' } }), prisma.mind.findMany({ orderBy: { id: 'asc' } }), prisma.comment.findMany({ orderBy: { id: 'asc' } }), prisma.like.count(), prisma.follow.count(), prisma.communityVote.count()]));
    const before = await dump();
    await seedDemo(prisma);
    expect(await seedCommunity(prisma)).toBe(false);
    expect(await dump()).toBe(before);

    const ideas = await prisma.idea.findMany({ include: { image: true, _count: { select: { likes: true, comments: true } } } });
    expect(ideas).toHaveLength(6);
    for (const i of ideas) {
      expect(i.image!.bytes.length).toBeLessThanOrEqual(150 * 1024);
      expect(parseChartState(i.chartState, i.symbol, i.interval as ChartInterval)).toEqual(i.chartState);
      expect([i.likeCount, i.commentCount]).toEqual([i._count.likes, i._count.comments]);
      expect(i.title.length).toBeGreaterThanOrEqual(10);
      expect(i.title.length).toBeLessThanOrEqual(120);
      expect(i.body.length).toBeGreaterThanOrEqual(100);
    }
    const minds = await prisma.mind.findMany({ include: { _count: { select: { likes: true, comments: true } } } });
    for (const m of minds) expect([m.likeCount, m.commentCount]).toEqual([m._count.likes, m._count.comments]);
    expect(await app.get(ModerationService).hasWork()).toBe(false); // no AI request for texts of this repository
  });

  it('AC-OPS-02 the seeded demo alert is created before it is triggered', async () => {
    await seedDemo(prisma);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: DEMO_EMAIL } });
    const triggered = await prisma.alert.findMany({ where: { userId: user.id, triggeredAt: { not: null } }, include: { notifications: true } });
    expect(triggered).toHaveLength(1);
    for (const a of triggered) {
      expect(a.createdAt.getTime()).toBeLessThan(a.triggeredAt!.getTime());
      expect(a.notifications.map((n) => n.createdAt.getTime())).toEqual([a.triggeredAt!.getTime()]);
    }
  });

  it('its people are verified, can log in and are shown like everybody else', async () => {
    const { body } = await http().post('/api/v1/auth/login').send({ email: COMMUNITY_EMAILS[0], password: DEMO_PASSWORD }).expect(200);
    expect(body.data.user).toMatchObject({ username: 'lan_pham', emailVerified: true, role: 'user' });
    expect((await http().get('/api/v1/users/lan_pham').expect(200)).body.data).toMatchObject({ displayName: 'Lan Phạm', followers: 2, following: 1, ideas: 2 });
    expect((await http().get('/api/v1/ideas').expect(200)).body.data.items).toHaveLength(6);
  });

  it('only for a database on this machine', () => {
    for (const url of ['postgresql://app:app@localhost:5432/crypto_alert', 'postgresql://app:app@127.0.0.1:5432/x', 'postgresql://app@[::1]:5432/x']) expect(isLocalDatabase(url)).toBe(true);
    for (const url of [undefined, '', 'not a url', 'postgresql://u@postgres.railway.internal:5432/railway', 'postgresql://u@localhost.example.com/x', 'postgresql://localhost@host.proxy.rlwy.net:1234/railway']) expect(isLocalDatabase(url)).toBe(false);
  });
});
