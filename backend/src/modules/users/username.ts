import { Prisma } from '@prisma/client';

export const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;
export const USERNAME_MAX = 20;
const BASE_MAX = 16;
export const RESERVED_USERNAMES: readonly string[] = [
  'admin', 'administrator', 'moderator', 'mod', 'me', 'api', 'new', 'settings', 'support', 'system', 'crypto', 'cryptoalert', 'root', 'null', 'undefined',
]; // prettier-ignore

/**
 * "Lê Hoàng Chiến" → "le_hoang_chien". From the display name, never from the email (it would make the address guessable).
 * The migration `phase7e_community` has the same steps in SQL: a change here does not change names that exist.
 */
export function usernameBase(displayName: string): string {
  const base = displayName
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, BASE_MAX)
    .replace(/_+$/, '');
  return base.length < 3 ? 'user' : base;
}

/** The base itself, or the smallest free `<base>_<n>`; never longer than 20 characters. */
export function pickUsername(base: string, taken: ReadonlySet<string>): string {
  const free = (name: string) => !RESERVED_USERNAMES.includes(name) && !taken.has(name);
  if (free(base)) return base;
  for (let n = 1; ; n++) {
    const suffix = `_${n}`;
    const name = `${base.slice(0, USERNAME_MAX - suffix.length).replace(/_+$/, '')}${suffix}`;
    if (free(name)) return name;
  }
}

export async function freeUsername(db: Pick<Prisma.TransactionClient, 'user'>, displayName: string): Promise<string> {
  const base = usernameBase(displayName);
  // A long base is cut to make room for the number, so every name that starts with its first 12 characters may collide.
  const rows = await db.user.findMany({ where: { username: { startsWith: base.slice(0, 12).replace(/_/g, '\\_') } }, select: { username: true } });
  return pickUsername(base, new Set(rows.map((r) => r.username)));
}

/** Two people with the same name can register at the same moment; the loser of the race picks the next name. */
export const USERNAME_ATTEMPTS = 5;
export const isUniqueViolation = (e: unknown): e is Prisma.PrismaClientKnownRequestError => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
export const isUsernameTaken = (e: unknown): boolean => isUniqueViolation(e) && JSON.stringify(e.meta?.target ?? '').includes('username');
