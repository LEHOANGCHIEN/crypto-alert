import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/app-error';
import { PrismaService } from '../../prisma/prisma.service';
import { PUBLIC, type Viewer } from './visibility';

/** The only fields of another person that ever leave the server: never email, id or role. */
export const authorSelect = { username: true, displayName: true } as const;
export const profileCardSelect = { ...authorSelect, bio: true } as const;

export type Author = { username: string; displayName: string };
export type ProfileCard = Author & { bio: string | null };
export type PublicProfile = ProfileCard & { joinedAt: string; followers: number; following: number; ideas: number; minds: number; followedByMe: boolean };

/** API.md §3.15, `GET /users/:username`. */
@Injectable()
export class ProfilesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Usernames are stored in lower case; `/u/Demo` finds `demo`. */
  async idOf(username: string): Promise<number> {
    const user = await this.prisma.user.findUnique({ where: { username: username.toLowerCase() }, select: { id: true } });
    if (!user) throw new AppError('USER_NOT_FOUND');
    return user.id;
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
}
