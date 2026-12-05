import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';

/**
 * The AI assistant (reviews/phase-7f-assistant.decision.md): Gemini function calling over our own read-only tools plus one draft tool;
 * writes happen only through a user's click (confirm-alert). Conversations are stored per user (≤ 50).
 */
@Module({ imports: [AiModule] })
export class AssistantModule {}
