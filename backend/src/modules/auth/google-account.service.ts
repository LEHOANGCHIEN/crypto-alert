import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { displayNameFor } from './identity/display-name';
import type { ExternalIdentity } from './identity/identity-provider.interface';

/**
 * Account resolution after a successful, email-verified Google sign-in (decision 7c2 §1.3, §10). Everything happens in ONE
 * transaction, so a failure leaves no half-created user, no orphan identity and no revoked sessions behind.
 */
@Injectable()
export class GoogleAccountService {
  constructor(private readonly prisma: PrismaService) {}

  /** A unique-violation race (two callbacks for the same new person) is retried once: the second run then finds the committed rows. */
  async resolve(identity: ExternalIdentity): Promise<{ userId: number }> {
    try {
      return await this.run(identity);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return this.run(identity);
      throw e;
    }
  }

  private run(identity: ExternalIdentity): Promise<{ userId: number }> {
    const email = identity.email.trim().toLowerCase();
    return this.prisma.$transaction(async (tx) => {
      // 1. The identity is already linked: that user. Nothing is revoked.
      const linked = await tx.userIdentity.findUnique({
        where: { provider_subject: { provider: 'GOOGLE', subject: identity.sub } },
        select: { userId: true },
      });
      if (linked) return { userId: linked.userId };

      // 2. Same (verified) email: link the identity to that account.
      const existing = await tx.user.findUnique({ where: { email }, select: { id: true } });
      if (existing) {
        // Pre-account-takeover mitigation: sessions opened with the account's password before the link end here. The new Google
        // session is issued after the commit. (Residual risk: ARCHITECTURE ADR-18.) The revoke comes before the identity insert:
        // if the insert fails, the rollback gives the revoked sessions back.
        const hasPassword = (await tx.user.count({ where: { id: existing.id, passwordHash: { not: null } } })) > 0;
        if (hasPassword) await tx.refreshToken.updateMany({ where: { userId: existing.id, revokedAt: null }, data: { revokedAt: new Date() } });
        await tx.userIdentity.create({ data: { userId: existing.id, provider: 'GOOGLE', subject: identity.sub, email } });
        return { userId: existing.id };
      }

      // 3. New person: account without password (+ default settings, locale vi), then the identity — separate statements on purpose.
      const user = await tx.user.create({
        data: { email, passwordHash: null, displayName: displayNameFor(identity.name, email), settings: { create: { locale: 'vi' } } },
        select: { id: true },
      });
      await tx.userIdentity.create({ data: { userId: user.id, provider: 'GOOGLE', subject: identity.sub, email } });
      return { userId: user.id };
    });
  }
}
