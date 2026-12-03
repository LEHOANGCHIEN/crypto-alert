import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { EmailModule } from '../email/email.module';
import { NewsModule } from '../news/news.module';
import { HealthController } from './health.controller';

@Module({ imports: [EmailModule, AiModule, NewsModule], controllers: [HealthController] })
export class HealthModule {}
