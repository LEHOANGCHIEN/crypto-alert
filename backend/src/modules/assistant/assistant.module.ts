import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { AuthModule } from '../auth/auth.module';
import { CatalogModule } from '../catalog/catalog.module';
import { NewsModule } from '../news/news.module';
import { ScreenerModule } from '../screener/screener.module';
import { SentimentModule } from '../sentiment/sentiment.module';
import { SymbolsModule } from '../symbols/symbols.module';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';
import { AssistantToolsService } from './tools/assistant-tools.service';

/**
 * The AI assistant (reviews/phase-7f-assistant.decision.md): Gemini function calling over our own read-only tools plus one draft tool;
 * writes happen only through a user's click (confirm-alert). Conversations are stored per user (≤ 50). MarketModule is global.
 */
@Module({
  imports: [AiModule, AuthModule, CatalogModule, NewsModule, ScreenerModule, SentimentModule, SymbolsModule],
  controllers: [AssistantController],
  providers: [AssistantToolsService, AssistantService],
  exports: [AssistantToolsService, AssistantService],
})
export class AssistantModule {}
