import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppError } from '../../common/app-error';
import { escapeLike } from '../../common/like';
import { sha256 } from '../../common/sha256';
import { PrismaService } from '../../prisma/prisma.service';
import { SymbolRegistry } from '../market/symbol-registry';
import { CLOCK } from '../sources/call-budget.service';
import { parseChartState, type ChartInterval, type ChartState } from './chart-state';
import { CommunityLimits } from './community-limits';
import { CommunityNotifier } from './community-notifier.service';
import { before, decodeKeyset, decodePopular, encodeKeyset, encodePopular, toPage, type Page } from './cursor';
import type { CreateIdeaDto, DirectionName, IdeasQueryDto, UpdateIdeaDto } from './dto/ideas.dto';
import { directionName, feedWhere, PAGE_SIZE, SEARCH_LIMIT, statusName, type PostStatusName } from './feed';
import { readImageInfo } from './image-info';
import { authorSelect, ProfilesService, type Author } from './profiles.service';
import { changeStatus, lockOwn } from './targets';
import { contentHash, editFields } from './text';
import { canEdit, canSee, isPublic, PUBLIC, PUBLIC_SQL, type Viewer } from './visibility';

const DAY_MS = 86_400_000;
const POPULAR_IDEA_DAYS = 30;
const POPULAR_LIKE_DAYS = 7;

export type IdeaCard = {
  id: number; symbol: string; interval: ChartInterval; direction: DirectionName; title: string; author: Author;
  likeCount: number; commentCount: number; status: PostStatusName; createdAt: Date; editedAt: Date | null;
}; // prettier-ignore
export type Idea = IdeaCard & { body: string; chartState: ChartState; likedByMe: boolean; canEdit: boolean };

const cardSelect = {
  id: true, symbol: true, interval: true, direction: true, title: true, likeCount: true, commentCount: true, status: true, createdAt: true, editedAt: true,
  author: { select: authorSelect },
} satisfies Prisma.IdeaSelect; // prettier-ignore
type CardRow = Prisma.IdeaGetPayload<{ select: typeof cardSelect }>;
const toCard = (r: CardRow): IdeaCard => ({ ...r, interval: r.interval as ChartInterval, direction: directionName(r.direction), status: statusName(r.status) });

/** API.md §3.15: ideas and their snapshots. */
@Injectable()
export class IdeasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfilesService,
    private readonly symbols: SymbolRegistry,
    private readonly limits: CommunityLimits,
    private readonly notifier: CommunityNotifier,
    @Inject(CLOCK) private readonly now: () => Date,
  ) {}

  async list(q: IdeasQueryDto, viewer: Viewer): Promise<Page<IdeaCard>> {
    const where = await feedWhere(q, viewer, this.profiles, this.symbols);
    const limit = q.limit ?? PAGE_SIZE;
    if (q.sort === 'popular' && !q.mine) return this.popular(q, limit, where.authorId as number | undefined);
    const rows = await this.prisma.idea.findMany({
      where: { AND: [where, q.cursor ? before(decodeKeyset(q.cursor)) : {}] },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: cardSelect,
    });
    return toPage(rows, limit, toCard, (r) => encodeKeyset({ at: r.createdAt, id: r.id }));
  }

  /** Ideas of the last 30 days by likes received in the last 7 days, then newest. Both windows end at the moment of the first page. */
  private async popular(q: IdeasQueryDto, limit: number, authorId?: number): Promise<Page<IdeaCard>> {
    const cursor = q.cursor ? decodePopular(q.cursor) : null;
    const asOf = cursor?.asOf ?? this.now();
    const ago = (days: number) => new Date(asOf.getTime() - days * DAY_MS);
    const ranked = await this.prisma.$queryRaw<{ id: number; likes: number; created_at: Date }[]>`
      SELECT id, likes, created_at FROM (
        SELECT i.id, i.created_at, (SELECT count(*)::int FROM likes l WHERE l.idea_id = i.id AND l.created_at > ${ago(POPULAR_LIKE_DAYS)} AND l.created_at <= ${asOf}) AS likes
        FROM ideas i
        WHERE ${PUBLIC_SQL('i')} AND i.created_at > ${ago(POPULAR_IDEA_DAYS)} AND i.created_at <= ${asOf}
          ${q.symbol === undefined ? Prisma.empty : Prisma.sql`AND i.symbol = ${q.symbol}`}
          ${authorId === undefined ? Prisma.empty : Prisma.sql`AND i.author_id = ${authorId}`}
      ) ranked
      ${cursor ? Prisma.sql`WHERE (likes, created_at, id) < (${cursor.likes}, ${cursor.at}, ${cursor.id})` : Prisma.empty}
      ORDER BY likes DESC, created_at DESC, id DESC
      LIMIT ${limit + 1}`;
    const cards = new Map((await this.prisma.idea.findMany({ where: { id: { in: ranked.map((r) => r.id) }, ...PUBLIC }, select: cardSelect })).map((r) => [r.id, r]));
    const page = toPage(ranked, limit, (r) => cards.get(r.id), (r) => encodePopular({ at: r.created_at, id: r.id, likes: r.likes, asOf }));
    return { items: page.items.filter((r) => r !== undefined).map(toCard), nextCursor: page.nextCursor };
  }

  /** The newest published ideas whose title contains the text. */
  async search(q: string): Promise<IdeaCard[]> {
    const rows = await this.prisma.idea.findMany({
      where: { ...PUBLIC, title: { contains: escapeLike(q), mode: 'insensitive' } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: SEARCH_LIMIT,
      select: cardSelect,
    });
    return rows.map(toCard);
  }

  async get(id: number, viewer: Viewer): Promise<Idea> {
    const row = await this.prisma.idea.findUnique({
      where: { id },
      select: { ...cardSelect, authorId: true, body: true, chartState: true, likes: { where: { userId: viewer?.id ?? 0 }, select: { id: true } } },
    });
    if (!row || !canSee(row, viewer)) throw new AppError('IDEA_NOT_FOUND');
    const { authorId, likes, body, chartState, ...card } = row;
    return { ...toCard(card), body, chartState: chartState as ChartState, likedByMe: likes.length > 0, canEdit: canEdit({ authorId, status: row.status }, viewer) };
  }

  /** The snapshot, with how long a browser may keep it. */
  async image(id: number, viewer: Viewer): Promise<{ bytes: Uint8Array; mime: string; cacheControl: string }> {
    const row = await this.prisma.idea.findUnique({ where: { id }, select: { authorId: true, status: true, image: { select: { bytes: true, mime: true } } } });
    if (!row?.image || !canSee(row, viewer)) throw new AppError('IDEA_NOT_FOUND');
    return { ...row.image, cacheControl: isPublic(row) ? 'public, max-age=31536000, immutable' : 'private, no-store' };
  }

  async create(userId: number, dto: CreateIdeaDto, file: Buffer | undefined): Promise<Idea> {
    const { symbol, interval, title } = dto;
    const body = dto.body ?? '';
    await this.symbols.require(symbol);
    const chartState = parseChartState(dto.chartState, symbol, interval);
    if (!chartState) throw new AppError('VALIDATION_ERROR', [{ field: 'chartState', code: 'INVALID_FORMAT' }]);
    const info = file ? readImageInfo(file) : null;
    if (!file || !info) throw new AppError('IMAGE_INVALID');
    await this.limits.take('community-post:ideas', userId);
    const { id } = await this.prisma.idea.create({
      data: {
        authorId: userId, symbol, interval, title, body, chartState, direction: dto.direction.toUpperCase() as Uppercase<DirectionName>,
        contentHash: contentHash({ title, body }),
        image: { create: { ...info, bytes: new Uint8Array(file), sha256: sha256(file) } },
      }, // prettier-ignore
      select: { id: true },
    });
    this.notifier.ideaPublished(id);
    return this.get(id, { id: userId, role: 'user' });
  }

  async update(id: number, viewer: NonNullable<Viewer>, dto: UpdateIdeaDto): Promise<Idea> {
    if (dto.title === undefined && dto.body === undefined && dto.direction === undefined) throw new AppError('VALIDATION_ERROR', [{ field: 'title', code: 'REQUIRED' }]);
    await this.prisma.$transaction(async (tx) => {
      await lockOwn(tx, 'idea', id, viewer);
      const row = await tx.idea.findUniqueOrThrow({ where: { id }, select: { title: true, body: true, direction: true, contentHash: true } });
      const next = { title: dto.title ?? row.title, body: dto.body ?? row.body, direction: (dto.direction?.toUpperCase() as Uppercase<DirectionName> | undefined) ?? row.direction };
      if (next.title === row.title && next.body === row.body && next.direction === row.direction) return;
      await tx.idea.update({ where: { id }, data: { ...next, ...editFields(row, next) } });
    });
    return this.get(id, viewer);
  }

  /** The row stays (its comments and reports point to it) but nobody sees it any more; the picture is really deleted. */
  async remove(id: number, viewer: NonNullable<Viewer>): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await changeStatus(tx, 'idea', await lockOwn(tx, 'idea', id, viewer), 'DELETED');
      await tx.ideaImage.deleteMany({ where: { ideaId: id } });
    });
  }
}
