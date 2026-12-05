/** DI token of the LLM provider (`LLM_PROVIDER`: gemini | mock | off). Only `AiService` injects it (docs/AI.md §2). */
export const LLM_PROVIDER = Symbol('LLM_PROVIDER');

export const AI_TASKS = ['news-enrich', 'coin-translate', 'moderate', 'news-translate'] as const;
export type AiTask = (typeof AI_TASKS)[number];
export type EmbedKind = 'document' | 'query';

/** `vector(768)` columns. */
export const EMBEDDING_DIMENSIONS = 768;

/** The small JSON-schema subset our prompts need; every property of an object is required. */
export type JsonSchema =
  | { type: 'string'; enum?: readonly string[] }
  | { type: 'integer' }
  | { type: 'array'; items: JsonSchema }
  | { type: 'object'; properties: Record<string, JsonSchema> };

export type GenerateRequest = { task: AiTask; system: string; input: string; schema: JsonSchema; maxOutputTokens: number };

export interface LlmProvider {
  readonly name: 'gemini' | 'mock' | 'off';
  isEnabled(): boolean;
  /** The parsed JSON answer, not validated yet (AiService does that). Throws `SourceError(code)`. */
  generateJson<T>(req: GenerateRequest): Promise<T>;
  /** One vector of 768 numbers per text, in the same order. Throws `SourceError(code)`. */
  embed(texts: string[], kind: EmbedKind): Promise<number[][]>;
}
