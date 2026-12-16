import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { DemoReadOnlyInterceptor } from '../../common/demo/demo-read-only.interceptor';
import { AlertsModule } from '../alerts/alerts.module';
import { AuthModule } from '../auth/auth.module';
import { DemoController } from './demo.controller';
import { DemoService } from './demo.service';

/** The demo account (Phase 8): its reset, its sign-in and the read-only rule for the whole API. */
@Module({
  imports: [AlertsModule, AuthModule],
  controllers: [DemoController],
  providers: [DemoService, { provide: APP_INTERCEPTOR, useClass: DemoReadOnlyInterceptor }],
  exports: [DemoService],
})
export class DemoModule {}
