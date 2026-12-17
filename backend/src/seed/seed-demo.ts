import * as argon2 from 'argon2';
import type { PrismaClient } from '@prisma/client';
import { freeUsername } from '../modules/users/username';

export const DEMO_EMAIL = 'demo@example.com';
export const DEMO_PASSWORD = 'Demo@123456';
export const DEMO_USERNAME = 'demo';

/** Idempotent demo data (docs/DATABASE.md §6). Touches only the demo user's rows. */
export async function seedDemo(prisma: PrismaClient): Promise<void> {
  const passwordHash = await argon2.hash(DEMO_PASSWORD, { type: argon2.argon2id });
  const now = new Date(); // the demo address is verified (Phase 7c3)
  const owner = await prisma.user.findUnique({ where: { username: DEMO_USERNAME }, select: { email: true } });
  const free = owner === null || owner.email === DEMO_EMAIL; // somebody else may have chosen it
  const user = await prisma.user.upsert({
    where: { email: DEMO_EMAIL },
    update: { passwordHash, ...(free && { username: DEMO_USERNAME }), displayName: 'Demo User', role: 'user', emailVerifiedAt: now },
    create: { email: DEMO_EMAIL, passwordHash, username: free ? DEMO_USERNAME : await freeUsername(prisma, DEMO_USERNAME), displayName: 'Demo User', role: 'user', emailVerifiedAt: now },
  });
  await prisma.userSettings.upsert({
    where: { userId: user.id },
    update: { locale: 'vi', theme: 'dark', timezone: 'Asia/Ho_Chi_Minh' },
    create: { userId: user.id, locale: 'vi', theme: 'dark', timezone: 'Asia/Ho_Chi_Minh' },
  });

  await prisma.$transaction(async (tx) => {
    await tx.notification.deleteMany({ where: { userId: user.id } });
    await tx.alert.deleteMany({ where: { userId: user.id } });
    await tx.watchlistItem.deleteMany({ where: { userId: user.id } });

    const base = Date.now();
    for (const [i, symbol] of ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'].entries()) {
      await tx.watchlistItem.create({ data: { userId: user.id, symbol, createdAt: new Date(base + i) } });
    }
    await tx.alert.create({ data: { userId: user.id, symbol: 'BTCUSDT', condition: 'ABOVE', targetPrice: 1000000 } });
    await tx.alert.create({ data: { userId: user.id, symbol: 'ETHUSDT', condition: 'BELOW', targetPrice: 100 } });
    const triggeredAt = new Date(base - 60 * 60 * 1000);
    const triggered = await tx.alert.create({
      data: {
        userId: user.id,
        symbol: 'SOLUSDT',
        condition: 'ABOVE',
        targetPrice: 100,
        status: 'TRIGGERED',
        triggeredPrice: 101.5,
        triggeredAt,
        createdAt: new Date(base - 2 * 60 * 60 * 1000),
      },
    });
    await tx.notification.create({
      data: {
        userId: user.id,
        alertId: triggered.id,
        type: 'ALERT_TRIGGERED',
        payload: { alertId: triggered.id, symbol: 'SOLUSDT', condition: 'ABOVE', targetPrice: 100, triggeredPrice: 101.5 },
        createdAt: triggeredAt,
      },
    });
  });
}
