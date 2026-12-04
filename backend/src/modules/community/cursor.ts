import { AppError } from '../../common/app-error';

/** Position after an item of a list ordered by (time, id). */
export type Keyset = { at: Date; id: number };
/** `popular` also needs the number of likes, and the moment both of its windows end, so every page counts the same likes. */
export type PopularCursor = Keyset & { likes: number; asOf: Date };

const encode = (parts: number[]): string => Buffer.from(parts.join('.')).toString('base64url');

function decode(raw: string, count: number): number[] {
  const text = Buffer.from(raw, 'base64url').toString('latin1');
  const parts = /^\d{1,15}(\.\d{1,15})*$/.test(text) ? text.split('.').map(Number) : [];
  const [at = Infinity, id = Infinity, likes = 0, asOf = 0] = parts;
  if (parts.length !== count || at > 8.64e15 || id > 2_147_483_647 || likes > 2_147_483_647 || asOf > 8.64e15) throw new AppError('VALIDATION_ERROR', [{ field: 'cursor', code: 'INVALID_TYPE' }]);
  return parts;
}

export const encodeKeyset = (c: Keyset): string => encode([c.at.getTime(), c.id]);
export function decodeKeyset(raw: string): Keyset {
  const [at, id] = decode(raw, 2);
  return { at: new Date(at), id };
}

export const encodePopular = (c: PopularCursor): string => encode([c.at.getTime(), c.id, c.likes, c.asOf.getTime()]);
export function decodePopular(raw: string): PopularCursor {
  const [at, id, likes, asOf] = decode(raw, 4);
  return { at: new Date(at), id, likes, asOf: new Date(asOf) };
}

/** Position in the moderation queue, which mixes ideas, minds and comments: their ids can be equal. */
export type QueueCursor = Keyset & { kind: number };
export const encodeQueue = (c: QueueCursor): string => encode([c.at.getTime(), c.id, c.kind]);
export function decodeQueue(raw: string): QueueCursor {
  const [at, id, kind] = decode(raw, 3);
  return { at: new Date(at), id, kind };
}

/** Rows after the cursor, newest first (or oldest first), for `orderBy: [{ createdAt }, { id }]`. */
export const before = (c: Keyset) => ({ OR: [{ createdAt: { lt: c.at } }, { createdAt: c.at, id: { lt: c.id } }] });
export const after = (c: Keyset) => ({ OR: [{ createdAt: { gt: c.at } }, { createdAt: c.at, id: { gt: c.id } }] });

export type Page<T> = { items: T[]; nextCursor: string | null };

/** `rows` was read with `limit + 1`: the extra row only tells that there is a next page. */
export function toPage<Row, T>(rows: Row[], limit: number, map: (row: Row) => T, cursorOf: (row: Row) => string): Page<T> {
  const shown = rows.slice(0, limit);
  return { items: shown.map(map), nextCursor: rows.length > limit ? cursorOf(shown[shown.length - 1]) : null };
}
