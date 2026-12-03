import { AppError } from '../../common/app-error';

/** Where the next page starts: after an article (newest first) or at a position of the ranked semantic result. */
export type NewsCursor = { kind: 'time'; at: Date; id: number } | { kind: 'rank'; offset: number };

export const encodeCursor = (c: NewsCursor): string => Buffer.from(c.kind === 'time' ? `t.${c.at.getTime()}.${c.id}` : `r.${c.offset}`).toString('base64url');

export function decodeCursor(raw: string): NewsCursor {
  const text = Buffer.from(raw, 'base64url').toString('latin1');
  const time = /^t\.(\d{1,15})\.(\d{1,10})$/.exec(text);
  if (time && Number(time[2]) <= 2_147_483_647 && Number(time[1]) <= 8.64e15) return { kind: 'time', at: new Date(Number(time[1])), id: Number(time[2]) };
  const rank = /^r\.(\d{1,3})$/.exec(text);
  if (rank) return { kind: 'rank', offset: Number(rank[1]) };
  throw new AppError('VALIDATION_ERROR', [{ field: 'cursor', code: 'INVALID_TYPE' }]);
}
