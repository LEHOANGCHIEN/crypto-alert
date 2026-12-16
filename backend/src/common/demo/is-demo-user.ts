import type { Prisma } from '@prisma/client';

export const isDemoUser = async (db: Pick<Prisma.TransactionClient, 'user'>, userId: number): Promise<boolean> =>
  (await db.user.findUnique({ where: { id: userId }, select: { isDemo: true } }))?.isDemo === true;
