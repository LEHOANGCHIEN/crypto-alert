import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { AppError } from '../../common/app-error';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';

/** Posting, commenting and reporting need a verified email. Use it after JwtAuthGuard. */
@Injectable()
export class VerifiedEmailGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { user } = context.switchToHttp().getRequest<{ user: AuthUser }>();
    const row = await this.prisma.user.findUnique({ where: { id: user.id }, select: { emailVerifiedAt: true } });
    if (!row) throw new AppError('UNAUTHENTICATED');
    if (!row.emailVerifiedAt) throw new AppError('EMAIL_NOT_VERIFIED');
    return true;
  }
}
