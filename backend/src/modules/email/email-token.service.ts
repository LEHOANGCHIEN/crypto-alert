import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import type { EmailTokenPurpose } from './email-provider.interface';

export const TOKEN_TTL_MS: Record<EmailTokenPurpose, number> = { RESET_PASSWORD: 30 * 60_000, VERIFY_EMAIL: 24 * 3_600_000 };
const CLEANUP_AFTER_MS = 7 * 86_400_000;

export const hashEmailToken = (raw: string): string => createHash('sha256').update(raw).digest('hex');
export const newEmailToken = (): string => randomBytes(32).toString('base64url');

/** Single-use account email tokens (decision 7c3 §3): only the SHA-256 is stored; only the newest token of a purpose works. */
@Injectable()
export class EmailTokenService {
  constructor(private readonly prisma: PrismaService) {}

  /** Returns the raw token (43 chars) — the only moment it exists besides the link in the email. */
  async issue(userId: number, purpose: EmailTokenPurpose): Promise<string> {
    const raw = newEmailToken();
    await this.prisma.$transaction(async (tx) => {
      // Serialises concurrent issues for one user, so "only the newest link works" also holds under a race.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
      await tx.emailToken.deleteMany({ where: { userId, expiresAt: { lt: new Date(Date.now() - CLEANUP_AFTER_MS) } } });
      await tx.emailToken.updateMany({ where: { userId, purpose, usedAt: null }, data: { usedAt: new Date() } });
      await tx.emailToken.create({ data: { userId, purpose, tokenHash: hashEmailToken(raw), expiresAt: new Date(Date.now() + TOKEN_TTL_MS[purpose]) } });
    });
    return raw;
  }

  /**
   * Atomic single use: one UPDATE … RETURNING inside the caller's transaction (the same one that applies the effect), so two
   * parallel consumes yield exactly one winner. Returns the token's user id, or null for unknown / wrong purpose / used / expired.
   */
  async consume(tx: Prisma.TransactionClient, raw: string, purpose: EmailTokenPurpose): Promise<number | null> {
    const rows = await tx.$queryRaw<{ user_id: number }[]>(Prisma.sql`
      UPDATE email_tokens SET used_at = now()
      WHERE token_hash = ${hashEmailToken(raw)} AND purpose = ${purpose}::email_token_purpose AND used_at IS NULL AND expires_at > now()
      RETURNING user_id`);
    return rows.length === 1 ? rows[0].user_id : null;
  }

  /** `POST /test/email/expire-tokens` */
  async expireAllOf(email: string): Promise<void> {
    await this.prisma.$executeRaw`UPDATE email_tokens SET expires_at = now() - interval '1 minute' WHERE user_id IN (SELECT id FROM users WHERE email = ${email})`;
  }
}
