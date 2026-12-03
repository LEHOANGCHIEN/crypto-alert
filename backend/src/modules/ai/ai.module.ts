import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import { AiService } from './ai.service';
import { CoinTranslationService } from './coin-translation.service';
import { GeminiProvider } from './gemini.provider';
import { LLM_PROVIDER, type LlmProvider } from './llm-provider.interface';
import { MockLlmProvider } from './mock-llm.provider';
import { OffLlmProvider } from './off-llm.provider';
import { QueryCacheRepository } from './query-cache.repository';
import { QueryEmbeddingService } from './query-embedding.service';

/** `LLM_PROVIDER` → provider; `gemini` without a key is `off` + one warning (the app must boot without any AI). */
export function createLlmProvider(c: Pick<ConfigService<Env, true>, 'get'>): LlmProvider {
  const kind = c.get('LLM_PROVIDER', { infer: true });
  if (kind === 'mock') return new MockLlmProvider();
  if (kind === 'gemini') {
    const key = c.get('GEMINI_API_KEY', { infer: true });
    if (key !== '') return new GeminiProvider(key, c.get('GEMINI_MODEL', { infer: true }), c.get('GEMINI_EMBED_MODEL', { infer: true }));
    new Logger('Ai').warn('AI is off: LLM_PROVIDER=gemini needs GEMINI_API_KEY');
  }
  return new OffLlmProvider();
}

@Module({
  providers: [AiService, CoinTranslationService, QueryCacheRepository, QueryEmbeddingService, { provide: LLM_PROVIDER, inject: [ConfigService], useFactory: createLlmProvider }],
  exports: [AiService, CoinTranslationService, QueryEmbeddingService, LLM_PROVIDER],
})
export class AiModule {}
