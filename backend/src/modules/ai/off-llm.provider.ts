import { SourceError } from '../sources/source.types';
import type { ChatAnswer, LlmProvider } from './llm-provider.interface';

/** No AI (default, or `gemini` without a key): every AI feature degrades, nothing is ever called. */
export class OffLlmProvider implements LlmProvider {
  readonly name = 'off' as const;

  isEnabled(): boolean {
    return false;
  }

  async generateJson<T>(): Promise<T> {
    throw new SourceError('AI_OFF');
  }

  async embed(): Promise<number[][]> {
    throw new SourceError('AI_OFF');
  }

  async chat(): Promise<ChatAnswer> {
    throw new SourceError('AI_OFF');
  }
}
