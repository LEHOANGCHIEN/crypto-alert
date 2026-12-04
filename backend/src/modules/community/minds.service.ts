import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppError } from '../../common/app-error';
import { PrismaService } from '../../prisma/prisma.service';
import { SymbolRegistry } from '../market/symbol-registry';
import { CommunityLimits } from './community-limits';
import { before, decodeKeyset, encodeKeyset, toPage, type Page } from './cursor';
import type { CreateMindDto } from './dto/community.dto';
import type { MindsQueryDto } from './dto/ideas.dto';
import { feedWhere, PAGE_SIZE, statusName, type PostStatusName } from './feed';
import { authorSelect, ProfilesService, type Author } from './profiles.service';
import { changeStatus, lockOwn } from './targets';
import { contentHash, editFields } from './text';
import { canEdit, canSee, type Viewer } from './visibility';

export type Mind = { id: number; symbol: string; body: string; author: Author; likeCount: number; commentCount: number; likedByMe: boolean; canEdit: boolean; status: PostStatusName; createdAt: Date; editedAt: Date | null };

const mindSelect = (viewer: Viewer) =>
  ({
    id: true, symbol: true, body: true, authorId: true, likeCount: true, commentCount: true, status: true, createdAt: true, editedAt: true,
    author: { select: authorSelect },
    likes: { where: { userId: viewer?.id ?? 0 }, select: { id: true } },
  }) satisfies Prisma.MindSelect; // prettier-ignore
type MindRow = Prisma.MindGetPayload<{ select: ReturnType<typeof mindSelect> }>;

const toMind =
  (viewer: Viewer) =>
  ({ authorId, likes, ...row }: MindRow): Mind => ({ ...row, status: statusName(row.status), likedByMe: likes.length > 0, canEdit: canEdit({ authorId, status: row.status }, viewer) });

/** API.md §3.15: short posts about one coin. */
@Injectable()
export class MindsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfilesService,
    private readonly symbols: SymbolRegistry,
    private readonly limits: CommunityLimits,
  ) {}

  async list(q: MindsQueryDto, viewer: Viewer): Promise<Page<Mind>> {
    const where = await feedWhere(q, viewer, this.profiles, this.symbols);
    const limit = q.limit ?? PAGE_SIZE;
    const rows = await this.prisma.mind.findMany({
      where: { AND: [where, q.cursor ? before(decodeKeyset(q.cursor)) : {}] },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: mindSelect(viewer),
    });
    return toPage(rows, limit, toMind(viewer), (r) => encodeKeyset({ at: r.createdAt, id: r.id }));
  }

  async get(id: number, viewer: Viewer): Promise<Mind> {
    const row = await this.prisma.mind.findUnique({ where: { id }, select: mindSelect(viewer) });
    if (!row || !canSee(row, viewer)) throw new AppError('MIND_NOT_FOUND');
    return toMind(viewer)(row);
  }

  async create(viewer: NonNullable<Viewer>, dto: CreateMindDto): Promise<Mind> {
    await this.symbols.require(dto.symbol);
    await this.limits.take('community-post:minds', viewer.id);
    const { id } = await this.prisma.mind.create({ data: { authorId: viewer.id, symbol: dto.symbol, body: dto.body, contentHash: contentHash(dto) }, select: { id: true } });
    return this.get(id, viewer);
  }

  async update(id: number, viewer: NonNullable<Viewer>, body: string): Promise<Mind> {
    await this.prisma.$transaction(async (tx) => {
      const mind = await lockOwn(tx, 'mind', id, viewer);
      if (mind.body !== body) await tx.mind.update({ where: { id }, data: { body, ...editFields(mind, { body }) } });
    });
    return this.get(id, viewer);
  }

  async remove(id: number, viewer: NonNullable<Viewer>): Promise<void> {
    await this.prisma.$transaction(async (tx) => changeStatus(tx, 'mind', await lockOwn(tx, 'mind', id, viewer), 'DELETED'));
  }
}
