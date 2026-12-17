import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/app-error';
import { PrismaService } from '../../prisma/prisma.service';
import { freeUsername, isUniqueViolation, USERNAME_ATTEMPTS } from '../users/username';
import { displayNameFor } from './identity/display-name';
import type { ExternalIdentity } from './identity/identity-provider.interface';

/**
 * Account resolution after a successful, email-verified Google sign-in (decision 7c2 §1.3, §10; 7c3 §5). Everything happens in ONE
 * transaction, so a failure leaves no half-created user, no orphan identity and no revoked sessions behind.
 */
@Injectable()
export class GoogleAccountService {
  constructor(private readonly prisma: PrismaService) {}

  /** A unique-violation race (two callbacks for the same new person, or two people with the same name) is retried: the next run finds the committed rows. */
  async resolve(identity: ExternalIdentity): Promise<{ userId: number }> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.run(identity);
      } catch (e) {
        if (!isUniqueViolation(e) || attempt >= USERNAME_ATTEMPTS) throw e;
      }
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

      // 2. Same (verified by Google) email: link the identity to that account.
      const existing = await tx.user.findUnique({ where: { email }, select: { id: true, emailVerifiedAt: true, isDemo: true } });
      if (existing?.isDemo) throw new AppError('DEMO_READ_ONLY'); // no Google account can be linked to the demo
      if (existing) {
        if (existing.emailVerifiedAt === null) {
          // Decision 7c3 §5 (closes ADR-18's residual risk): the address of this account was never proven, so whoever set its
          // password may not own the mailbox. The password is cleared and every session ended; Google has just proven the
          // address, so the real owner can set a new password later (/account or "Forgot password").
          await tx.user.update({ where: { id: existing.id }, data: { passwordHash: null, emailVerifiedAt: new Date() } });
          await tx.refreshToken.updateMany({ where: { userId: existing.id, revokedAt: null }, data: { revokedAt: new Date() } });
        } else {
          // Verified account: unchanged 7c2 behaviour. Sessions opened with its password before the link end here (the new Google
          // session is issued after the commit). The revoke comes before the identity insert: if the insert fails, the rollback
          // gives the revoked sessions back.
          const hasPassword = (await tx.user.count({ where: { id: existing.id, passwordHash: { not: null } } })) > 0;
          if (hasPassword) await tx.refreshToken.updateMany({ where: { userId: existing.id, revokedAt: null }, data: { revokedAt: new Date() } });
        }
        await tx.userIdentity.create({ data: { userId: existing.id, provider: 'GOOGLE', subject: identity.sub, email } });
        return { userId: existing.id };
      }

      // 3. New person: account without password (+ default settings, locale vi), then the identity — separate statements on purpose.
      const displayName = displayNameFor(identity.name, email);
      const user = await tx.user.create({
        data: { email, passwordHash: null, emailVerifiedAt: new Date(), username: await freeUsername(tx, displayName), displayName, settings: { create: { locale: 'vi' } } },
        select: { id: true },
      });
      await tx.userIdentity.create({ data: { userId: user.id, provider: 'GOOGLE', subject: identity.sub, email } });
      return { userId: user.id };
    });
  }
}
