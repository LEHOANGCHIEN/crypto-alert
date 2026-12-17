import { Module } from '@nestjs/common';
import { DemoQuotaService } from './demo-quota.service';

/** Prisma and the call counter come from global modules. */
@Module({ providers: [DemoQuotaService], exports: [DemoQuotaService] })
export class DemoQuotaModule {}
