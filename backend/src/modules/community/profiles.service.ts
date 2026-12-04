import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/app-error';
import { escapeLike } from '../../common/like';
import { PrismaService } from '../../prisma/prisma.service';
import { decodeKeyset, encodeKeyset, toPage, type Page } from './cursor';
import type { PageQueryDto } from './dto/ideas.dto';
import { SEARCH_LIMIT } from './feed';
import { PUBLIC, type Viewer } from './visibility';

/** The only fields of another person that ever leave the server: never email, id or role. */
export const authorSelect = { username: true, displayName: true } as const;
export const profileCardSelect = { ...authorSelect, bio: true } as const;

export type Author = { username: string; displayName: string };
export type ProfileCard = Author & { bio: string | null };
export type PublicProfile = ProfileCard & { joinedAt: string; followers: number; following: number; ideas: number; minds: number; followedByMe: boolean };

const PEOPLE_PAGE = 20;

/** API.md §3.15, `GET /users/:username` and the two lists of people. */
@Injectable()
export class ProfilesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Usernames are stored in lower case; `/u/Demo` finds `demo`. */
  async idOf(username: string): Promise<number> {
    const user = await this.prisma.user.findUnique({ where: { username: username.toLowerCase() }, select: { id: true } });
    if (!user) throw new AppError('USER_NOT_FOUND');
    return user.id;
  }

  /** People whose username or display name starts with the text. */
  search(q: string): Promise<ProfileCard[]> {
    const starts = { startsWith: escapeLike(q), mode: 'insensitive' as const };
    return this.prisma.user.findMany({ where: { OR: [{ username: starts }, { displayName: starts }] }, orderBy: { username: 'asc' }, take: SEARCH_LIMIT, select: profileCardSelect });
  }

  async get(username: string, viewer: Viewer): Promise<PublicProfile> {
    const id = await this.idOf(username);
    const [user, followers, following, ideas, minds, mine] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id }, select: { ...profileCardSelect, createdAt: true } }),
      this.prisma.follow.count({ where: { followeeId: id } }),
      this.prisma.follow.count({ where: { followerId: id } }),
      this.prisma.idea.count({ where: { authorId: id, ...PUBLIC } }),
      this.prisma.mind.count({ where: { authorId: id, ...PUBLIC } }),
      viewer ? this.prisma.follow.count({ where: { followerId: viewer.id, followeeId: id } }) : 0,
    ]);
    const { createdAt, ...card } = user;
    return { ...card, joinedAt: createdAt.toISOString().slice(0, 7), followers, following, ideas, minds, followedByMe: mine > 0 };
  }

  /** Who follows this person, or whom they follow; newest follow first. */
  async people(username: string, side: 'followers' | 'following', q: PageQueryDto): Promise<Page<ProfileCard>> {
    const id = await this.idOf(username);
    const limit = q.limit ?? PEOPLE_PAGE;
    const [mine, theirs, person] = side === 'followers' ? (['followeeId', 'followerId', 'follower'] as const) : (['followerId', 'followeeId', 'followee'] as const);
    const cursor = q.cursor ? decodeKeyset(q.cursor) : null;
    const rows = await this.prisma.follow.findMany({
      where: { [mine]: id, ...(cursor && { OR: [{ createdAt: { lt: cursor.at } }, { createdAt: cursor.at, [theirs]: { lt: cursor.id } }] }) },
      orderBy: [{ createdAt: 'desc' }, { [theirs]: 'desc' }],
      take: limit + 1,
      select: { createdAt: true, followerId: true, followeeId: true, follower: { select: profileCardSelect }, followee: { select: profileCardSelect } },
    });
    return toPage(rows, limit, (r) => r[person], (r) => encodeKeyset({ at: r.createdAt, id: r[theirs] }));
  }
}
