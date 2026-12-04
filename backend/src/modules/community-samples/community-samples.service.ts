import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { sha256 } from '../../common/sha256';
import type { Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { parseChartState, type ChartState } from '../community/chart-state';
import { readImageInfo } from '../community/image-info';
import { contentHash } from '../community/text';
import { freeUsername } from '../users/username';
import { SAMPLE_BIO_SUFFIX, SAMPLE_EMAIL_DOMAIN, SAMPLE_FOLLOWS, SAMPLE_IDEAS, SAMPLE_MINDS, SAMPLE_USERS, SAMPLE_VOTES, type SampleComment, type Who } from './samples.data';

export type SamplesMode = Env['COMMUNITY_SAMPLES'];
export type LoadCounts = { users: number; ideas: number; minds: number; comments: number };
const HOUR = 3_600_000;
/** ~300 KB of images in one transaction: Prisma's default 5 s is too short on a busy database (coordinator review). */
export const LOAD_TX_OPTIONS = { timeout: 60_000, maxWait: 10_000 } as const;
const SAMPLE_EMAILS = { endsWith: `@${SAMPLE_EMAIL_DOMAIN}` };

/**
 * The folder with the snapshots and `charts.json`: found by walking up from this file, so it works from `src/` (tests, ts-node)
 * and from the compiled `dist/` alike (`backend/prisma/community-samples`).
 */
export function samplesDir(from = __dirname): string {
  for (let dir = from; ; dir = dirname(dir)) {
    const candidate = join(dir, 'prisma', 'community-samples');
    if (existsSync(join(candidate, 'charts.json'))) return candidate;
    if (dirname(dir) === dir) throw new Error('COMMUNITY_SAMPLES_DIR_MISSING');
  }
}

/** A short, data-free code for the log: never a message, a stack or any content. */
function errorCode(e: unknown): string {
  if (e instanceof Prisma.PrismaClientKnownRequestError) return e.code;
  if (e instanceof Error && /^[A-Z0-9_]+$/.test(e.message)) return e.message;
  return e instanceof Error ? e.name : 'UNKNOWN';
}

/**
 * `COMMUNITY_SAMPLES` (reviews/community-samples.decision.md §1): `load` / `remove` the sample community once, after the app is
 * listening, without ever blocking or failing the start. Rows are written directly: no CommunityNotifier, no socket event, no
 * notification row; everything counts as reviewed, so the AI moderation never reads it.
 */
@Injectable()
export class CommunitySamplesService {
  private readonly logger = new Logger('CommunitySamples');

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Called by `main.ts` after `listen`: returns at once, the work runs in the background. */
  start(): void {
    const mode = this.config.get('COMMUNITY_SAMPLES', { infer: true });
    if (mode === 'off') return;
    void this.run(mode).catch((e: unknown) => this.logger.error(JSON.stringify({ communitySamples: mode, error: errorCode(e) })));
  }

  async run(mode: SamplesMode): Promise<void> {
    if (mode === 'load') {
      const counts = await this.load();
      if (counts) this.logger.log(JSON.stringify({ communitySamples: 'load', ...counts }));
      else this.logger.log('community samples: already present');
    } else if (mode === 'remove') {
      this.logger.log(JSON.stringify({ communitySamples: 'remove', users: await this.remove() }));
    }
  }

  /** Everything of §2 in one transaction; `null` = the sample users exist already and nothing was changed. */
  async load(now = new Date()): Promise<LoadCounts | null> {
    if ((await this.prisma.user.count({ where: { email: SAMPLE_EMAILS } })) > 0) return null;
    const dir = samplesDir();
    const charts = (JSON.parse(readFileSync(join(dir, 'charts.json'), 'utf8')) as { charts: Record<string, unknown> }).charts;
    const at = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * HOUR);
    const reviewed = (text: { title?: string; body: string }) => {
      const hash = contentHash(text);
      return { contentHash: hash, modStatus: 'ALLOW' as const, modInputHash: hash, modAt: now, reviewedAt: now };
    };
    const counts: LoadCounts = { users: 0, ideas: 0, minds: 0, comments: 0 };

    await this.prisma.$transaction(async (tx) => {
      const ids = {} as Record<Who, number>;
      for (const [i, u] of SAMPLE_USERS.entries()) {
        const username = await freeUsername(tx, u.displayName);
        const data = {
          email: `${username}@${SAMPLE_EMAIL_DOMAIN}`, username, displayName: u.displayName, bio: `${u.bio}${SAMPLE_BIO_SUFFIX}`,
          passwordHash: null, emailVerifiedAt: at(24 * (30 + i)), createdAt: at(24 * (30 + i)), settings: { create: {} },
        }; // prettier-ignore
        ids[u.key] = (await tx.user.create({ data, select: { id: true } })).id;
        counts.users++;
      }
      const likes = (who: Who[], hoursAgo: number) => ({
        likeCount: who.length,
        likes: { create: who.map((w, i) => ({ userId: ids[w], createdAt: at(hoursAgo * (0.9 - 0.15 * i)) })) },
      });
      /** Comments after their target, each later than the one before, replies after their parent. */
      const addComments = async (on: { ideaId: number } | { mindId: number }, comments: SampleComment[], hoursAgo: number) => {
        let left = hoursAgo;
        const create = async (by: Who, body: string, parentId: number | null) => {
          left *= 0.75;
          counts.comments++;
          return (await tx.comment.create({ data: { authorId: ids[by], body, ...on, parentId, ...reviewed({ body }), createdAt: at(left) }, select: { id: true } })).id;
        };
        for (const c of comments) {
          const id = await create(c.by, c.body, null);
          for (const r of c.replies ?? []) await create(r.by, r.body, id);
        }
      };
      const countComments = (comments: SampleComment[] = []) => comments.reduce((n, c) => n + 1 + (c.replies?.length ?? 0), 0);

      for (const idea of SAMPLE_IDEAS) {
        const bytes = readFileSync(join(dir, `${idea.file}.webp`));
        const info = readImageInfo(bytes);
        const chartState = parseChartState(charts[idea.file], idea.symbol, idea.interval);
        if (!info || !chartState) throw new Error('COMMUNITY_SAMPLES_ASSET_INVALID');
        const { id } = await tx.idea.create({
          data: {
            authorId: ids[idea.by], symbol: idea.symbol, interval: idea.interval, direction: idea.direction, title: idea.title, body: idea.body,
            chartState: chartState as ChartState as unknown as Prisma.InputJsonObject, ...reviewed({ title: idea.title, body: idea.body }),
            createdAt: at(idea.hoursAgo), ...likes(idea.likes, idea.hoursAgo), commentCount: countComments(idea.comments),
            image: { create: { ...info, bytes: new Uint8Array(bytes), sha256: sha256(bytes) } },
          }, // prettier-ignore
          select: { id: true },
        });
        counts.ideas++;
        await addComments({ ideaId: id }, idea.comments ?? [], idea.hoursAgo);
      }
      for (const m of SAMPLE_MINDS) {
        const { id } = await tx.mind.create({
          data: { authorId: ids[m.by], symbol: m.symbol, body: m.body, ...reviewed({ body: m.body }), createdAt: at(m.hoursAgo), ...likes(m.likes, m.hoursAgo), commentCount: countComments(m.comments) },
          select: { id: true },
        });
        counts.minds++;
        await addComments({ mindId: id }, m.comments ?? [], m.hoursAgo);
      }
      await tx.follow.createMany({ data: SAMPLE_FOLLOWS.map(([a, b], i) => ({ followerId: ids[a], followeeId: ids[b], createdAt: at(100 - i * 10) })) });
      const day = new Date(now.toISOString().slice(0, 10));
      await tx.communityVote.createMany({ data: SAMPLE_VOTES.map(([who, symbol, side]) => ({ userId: ids[who], symbol, day, side })) });
    }, LOAD_TX_OPTIONS);
    return counts;
  }

  /** Deletes the sample users; CASCADE removes everything they wrote and everything attached to it. Returns the number of users. */
  async remove(): Promise<number> {
    return (await this.prisma.user.deleteMany({ where: { email: SAMPLE_EMAILS } })).count;
  }
}
