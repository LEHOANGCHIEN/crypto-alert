import { Module } from '@nestjs/common';
import { AlertsModule } from '../alerts/alerts.module';
import { AuthModule } from '../auth/auth.module';
import { EmailModule } from '../email/email.module';
import { DerivativesModule } from '../derivatives/derivatives.module';
import { RateLimitModule } from '../rate-limit/rate-limit.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { TestSupportController } from './test-support.controller';

@Module({ imports: [RateLimitModule, RealtimeModule, AlertsModule, DerivativesModule, AuthModule, EmailModule], controllers: [TestSupportController] })
export class TestSupportModule {}
