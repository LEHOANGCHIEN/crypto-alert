import { createHash } from 'node:crypto';

/** SHA-256 as 64 lower-case hex characters (the `CHAR(64)` hash columns of DATABASE.md). Texts are hashed as UTF-8. */
export const sha256 = (data: string | Uint8Array): string => createHash('sha256').update(data).digest('hex');
