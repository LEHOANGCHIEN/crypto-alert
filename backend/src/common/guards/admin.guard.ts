import { ExecutionContext, Injectable } from '@nestjs/common';
import { AppError } from '../app-error';
import type { AuthUser } from '../decorators/current-user.decorator';
import { JwtAuthGuard } from './jwt-auth.guard';

/** Logged in as an admin (the role is part of the access token); everybody else → FORBIDDEN. */
@Injectable()
export class AdminGuard extends JwtAuthGuard {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    await super.canActivate(context);
    if (context.switchToHttp().getRequest<{ user: AuthUser }>().user.role !== 'admin') throw new AppError('FORBIDDEN');
    return true;
  }
}
