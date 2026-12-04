import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../../common/app-error';
import { PrismaService } from '../../prisma/prisma.service';
import { SymbolRegistry } from '../market/symbol-registry';
import { CLOCK } from '../sources/call-budget.service';
import { CommunityLimits } from './community-limits';
import { CommunityNotifier } from './community-notifier.service';
import { ProfilesService } from './profiles.service';
import { requireVisible, type PostType } from './targets';
import type { Viewer } from './visibility';

type User = NonNullable<Viewer>;
export type Votes = { day: string; bull: number; bear: number; myVote: 'bull' | 'bear' | null };

/** API.md §3.15 and §3.13: likes, follows and the daily Bull/Bear vote. Every write can be repeated without changing the result. */
@Injectable()
export class ReactionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfilesService,
    private readonly symbols: SymbolRegistry,
    private readonly limits: CommunityLimits,
    private readonly notifier: CommunityNotifier,
    @Inject(CLOCK) private readonly now: () => Date,
  ) {}

  /** The counter moves by the number of rows that were really written, so two requests at once still make one like. */
  async setLike(type: PostType, id: number, user: User, liked: boolean): Promise<{ liked: boolean; likeCount: number }> {
    const post = await requireVisible(this.prisma, type, id, user);
    await this.limits.take('community-react', user.id);
    const like = { userId: user.id, ...(type === 'idea' ? { ideaId: id } : { mindId: id }) };
    const [result, written] = await this.prisma.$transaction(async (tx) => {
      const changed = liked ? (await tx.like.createMany({ data: [like], skipDuplicates: true })).count : -(await tx.like.deleteMany({ where: like })).count;
      const args = { where: { id }, data: { likeCount: { increment: changed } }, select: { likeCount: true } };
      const { likeCount } = type === 'idea' ? await tx.idea.update(args) : await tx.mind.update(args);
      return [{ liked, likeCount }, changed > 0 ? await this.notifier.likeIn(tx, post, user.id) : []] as const;
    });
    await this.notifier.send(written);
    return result;
  }

  async setFollow(username: string, user: User, following: boolean): Promise<{ following: boolean; followers: number }> {
    const followeeId = await this.profiles.idOf(username);
    if (followeeId === user.id) throw new AppError('CANNOT_FOLLOW_SELF');
    await this.limits.take('community-react', user.id);
    const follow = { followerId: user.id, followeeId };
    if (following) {
      const written = await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.follow.createMany({ data: [follow], skipDuplicates: true });
        return count > 0 ? this.notifier.followIn(tx, followeeId, user.id) : [];
      });
      await this.notifier.send(written);
    } else await this.prisma.follow.deleteMany({ where: follow });
    return { following, followers: await this.prisma.follow.count({ where: { followeeId } }) };
  }

  /** Midnight UTC of today: a new day starts without votes. */
  private today(): Date {
    return new Date(`${this.now().toISOString().slice(0, 10)}T00:00:00.000Z`);
  }

  async votes(symbol: string, viewer: Viewer): Promise<Votes> {
    await this.symbols.require(symbol);
    const day = this.today();
    const [sides, mine] = await Promise.all([
      this.prisma.communityVote.groupBy({ by: ['side'], where: { symbol, day }, _count: true }),
      viewer ? this.prisma.communityVote.findUnique({ where: { userId_symbol_day: { userId: viewer.id, symbol, day } }, select: { side: true } }) : null,
    ]);
    const count = (side: 'BULL' | 'BEAR') => sides.find((s) => s.side === side)?._count ?? 0;
    return { day: day.toISOString().slice(0, 10), bull: count('BULL'), bear: count('BEAR'), myVote: mine ? (mine.side.toLowerCase() as 'bull' | 'bear') : null };
  }

  /** `null` takes today's vote back. A second vote on the same day replaces the first. */
  async vote(symbol: string, user: User, side: 'bull' | 'bear' | null): Promise<Votes> {
    await this.symbols.require(symbol);
    await this.limits.take('community-react', user.id);
    const key = { userId: user.id, symbol, day: this.today() };
    if (side === null) await this.prisma.communityVote.deleteMany({ where: key });
    else {
      const value = side === 'bull' ? 'BULL' : 'BEAR';
      await this.prisma.communityVote.upsert({ where: { userId_symbol_day: key }, create: { ...key, side: value }, update: { side: value } });
    }
    return this.votes(symbol, user);
  }
}
