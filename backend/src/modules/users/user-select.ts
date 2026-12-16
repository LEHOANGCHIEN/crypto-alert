import type { Prisma } from '@prisma/client';

/** Every field of `UserSettings` (API.md §2). */
export const settingsSelect = { locale: true, theme: true, timezone: true, fontSize: true, reduceMotion: true, numberFormat: true, defaultInterval: true } as const;

/** The only user shape ever returned to clients: never passwordHash (CLAUDE.md). */
export const userPublicSelect = {
  id: true,
  email: true,
  username: true,
  displayName: true,
  bio: true,
  role: true,
  createdAt: true,
  emailVerifiedAt: true,
  isDemo: true,
  settings: { select: settingsSelect },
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
    username: u.username,
    displayName: u.displayName,
    bio: u.bio,
    role: u.role,
    createdAt: u.createdAt,
    settings: u.settings ?? { locale: 'vi' as const, theme: 'dark' as const, timezone: 'Asia/Ho_Chi_Minh', fontSize: 'md' as const, reduceMotion: false, numberFormat: null, defaultInterval: '1h' },
    hasPassword,
    identities: u.identities.map((i) => i.provider.toLowerCase() as 'google'),
    emailVerified: u.emailVerifiedAt !== null,
    isDemo: u.isDemo,
  };
}
