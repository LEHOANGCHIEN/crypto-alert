import { CallHandler, ExecutionContext, Injectable, type NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { Observable } from 'rxjs';
import { PrismaService } from '../../prisma/prisma.service';
import { AppError } from '../app-error';
import type { AuthUser } from '../decorators/current-user.decorator';
import { DEMO_ALLOWED } from './demo-allowed.decorator';
import { isDemoUser } from './is-demo-user';

const READS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Default deny for the demo account: any other method of a logged-in demo user is `DEMO_READ_ONLY` unless the handler is marked
 * `@DemoAllowed()`. An interceptor, so it runs after the auth guard (which names the user) and before pipes, uploads and the handler.
 * Routes without a session are checked in their services.
 */
@Injectable()
export class DemoReadOnlyInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    if (context.getType() === 'http') {
      const req = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
      if (req.user && !READS.has(req.method) && !this.reflector.get<boolean>(DEMO_ALLOWED, context.getHandler()) && (await isDemoUser(this.prisma, req.user.id))) {
        throw new AppError('DEMO_READ_ONLY');
      }
    }
    return next.handle();
  }
}
