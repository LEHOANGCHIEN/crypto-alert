import { createHash } from 'node:crypto';

/** SHA-256 as 64 lower-case hex characters (the `CHAR(64)` hash columns of DATABASE.md). */
export const sha256 = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');
