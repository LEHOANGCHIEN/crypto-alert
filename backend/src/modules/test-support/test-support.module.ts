import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { AlertsModule } from '../alerts/alerts.module';
import { AuthModule } from '../auth/auth.module';
import { EmailModule } from '../email/email.module';
import { DerivativesModule } from '../derivatives/derivatives.module';
import { RateLimitModule } from '../rate-limit/rate-limit.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { AiControlController } from './ai-control.controller';
import { TestSupportController } from './test-support.controller';

@Module({ imports: [RateLimitModule, RealtimeModule, AlertsModule, DerivativesModule, AuthModule, EmailModule, AiModule], controllers: [TestSupportController, AiControlController] })
export class TestSupportModule {}
