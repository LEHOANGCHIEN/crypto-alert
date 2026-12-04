import type { Prisma } from '@prisma/client';
import { AppError } from '../../common/app-error';
import type { ProfilesService } from './profiles.service';
import type { SymbolRegistry } from '../market/symbol-registry';
import { own, PUBLIC, type Viewer } from './visibility';

export const PAGE_SIZE = 20;
/** Ideas and people of one search, each. */
export const SEARCH_LIMIT = 5;
export type FeedQuery = { symbol?: string; author?: string; mine?: true; sort?: string; cursor?: string; limit?: number };
/** Filters that ideas and minds share; `following` is added as a relation filter, `mine` replaces the visibility rule. */
export type FeedWhere = Pick<Prisma.IdeaWhereInput & Prisma.MindWhereInput, 'authorId' | 'symbol' | 'status' | 'author'>;

/** Turns the query of `GET /ideas` and `GET /minds` into a filter. Only `mine` ever contains something that is not published. */
export async function feedWhere(q: FeedQuery, viewer: Viewer, profiles: ProfilesService, symbols: SymbolRegistry): Promise<FeedWhere> {
  if (!viewer && (q.mine || q.sort === 'following')) throw new AppError('UNAUTHENTICATED');
  const symbol = q.symbol === undefined ? {} : { symbol: (await symbols.require(q.symbol)).symbol };
  if (q.mine) return { ...own(viewer!.id), ...symbol };
  return {
    ...PUBLIC,
    ...symbol,
    ...(q.author === undefined ? {} : { authorId: await profiles.idOf(q.author) }),
    ...(q.sort === 'following' ? { author: { followers: { some: { followerId: viewer!.id } } } } : {}),
  };
}

const lower = <T extends string>(v: T): Lowercase<T> => v.toLowerCase() as Lowercase<T>;

/** `published` / `hidden` / `removed` of API.md §2. */
export type PostStatusName = 'published' | 'hidden' | 'removed';
export const statusName = (s: 'PUBLISHED' | 'HIDDEN' | 'REMOVED' | 'DELETED'): PostStatusName => lower(s) as PostStatusName;
export const directionName = (d: 'LONG' | 'SHORT' | 'NEUTRAL') => lower(d);
