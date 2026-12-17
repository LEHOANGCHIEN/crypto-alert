import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { AlertsModule } from '../alerts/alerts.module';
import { DemoModule } from '../demo/demo.module';
import { AuthModule } from '../auth/auth.module';
import { EmailModule } from '../email/email.module';
import { DerivativesModule } from '../derivatives/derivatives.module';
import { NewsModule } from '../news/news.module';
import { RateLimitModule } from '../rate-limit/rate-limit.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { AiControlController } from './ai-control.controller';
import { AssistantControlController } from './assistant-control.controller';
import { DemoControlController } from './demo-control.controller';
import { NewsControlController } from './news-control.controller';
import { TestSupportController } from './test-support.controller';
import { UserControlController } from './user-control.controller';

@Module({ imports: [RateLimitModule, RealtimeModule, AlertsModule, DerivativesModule, AuthModule, EmailModule, AiModule, NewsModule, DemoModule], controllers: [DemoControlController, TestSupportController, AiControlController, AssistantControlController, NewsControlController, UserControlController] })
export class TestSupportModule {}
