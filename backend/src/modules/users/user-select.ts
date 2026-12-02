import type { Prisma } from '@prisma/client';

/** The only user shape ever returned to clients: never passwordHash (CLAUDE.md). */
export const userPublicSelect = {
  id: true,
  email: true,
  displayName: true,
  role: true,
  createdAt: true,
  emailVerifiedAt: true,
  settings: { select: { locale: true, theme: true, timezone: true } },
  identities: { select: { provider: true }, orderBy: { id: 'asc' } },
} satisfies Prisma.UserSelect;

type Row = Prisma.UserGetPayload<{ select: typeof userPublicSelect }>;

/**
 * `hasPassword` is passed in, never read from the row: the hash itself is not selected here (it only exists inside AuthService /
 * PasswordService). `identities` are the linked sign-in providers, lower-case ("google").
 */
export function toUserMe(u: Row, hasPassword: boolean) {
  return {
    id: u.id,
    email: u.email,
    displayName: u.displayName,
    role: u.role,
    createdAt: u.createdAt,
    settings: u.settings ?? { locale: 'vi' as const, theme: 'dark' as const, timezone: 'Asia/Ho_Chi_Minh' },
    hasPassword,
    identities: u.identities.map((i) => i.provider.toLowerCase() as 'google'),
    emailVerified: u.emailVerifiedAt !== null,
  };
}
