/** DI token of the LLM provider (`LLM_PROVIDER`: gemini | mock | off). Only `AiService` injects it (docs/AI.md §2). */
export const LLM_PROVIDER = Symbol('LLM_PROVIDER');

export const AI_TASKS = ['news-enrich', 'coin-translate', 'moderate', 'news-translate', 'assistant', 'screener-nl'] as const;
export type AiTask = (typeof AI_TASKS)[number];
/** Tasks of `generateJson` (the assistant uses `chat`). */
export type GenerateTask = Exclude<AiTask, 'assistant'>;
export type EmbedKind = 'document' | 'query';

/** `vector(768)` columns. */
export const EMBEDDING_DIMENSIONS = 768;

/** The small JSON-schema subset our prompts need; every property of an object is required unless `required` lists fewer. */
export type JsonSchema =
  | { type: 'string'; enum?: readonly string[] }
  | { type: 'integer' }
  | { type: 'array'; items: JsonSchema }
  | { type: 'object'; properties: Record<string, JsonSchema>; required?: readonly string[] };

export type GenerateRequest = { task: GenerateTask; system: string; input: string; schema: JsonSchema; maxOutputTokens: number };

/**
 * A part of a Gemini content, kept **verbatim**: unknown keys (`thoughtSignature`, `thought`, `id`, …) travel with it, because the
 * model's own turn must be sent back unchanged in the next round (reviews/phase-7f-assistant.decision.md §3).
 */
export type TextPart = { text: string; thought?: boolean } & Record<string, unknown>;
export type FunctionCallPart = { functionCall: { name: string; args?: Record<string, unknown>; id?: string } } & Record<string, unknown>;
export type FunctionResponsePart = { functionResponse: { name: string; response: Record<string, unknown>; id?: string } };
export type ChatPart = TextPart | FunctionCallPart | FunctionResponsePart;
export type ChatContent = { role: 'user' | 'model'; parts: ChatPart[] };

/** Gemini's OpenAPI schema subset for tool parameters (upper-case types), sent as written. */
export type ToolSchema =
  | { type: 'STRING'; description?: string; enum?: readonly string[]; format?: 'enum'; minLength?: number; maxLength?: number }
  | { type: 'INTEGER' | 'NUMBER'; description?: string; minimum?: number; maximum?: number }
  | { type: 'ARRAY'; description?: string; items: ToolSchema; minItems?: number; maxItems?: number }
  | { type: 'OBJECT'; description?: string; properties: Record<string, ToolSchema>; required?: readonly string[] };
export type ToolDeclaration = { name: string; description: string; parameters?: ToolSchema };

export type ChatRequest = {
  task: 'assistant';
  system: string;
  contents: ChatContent[];
  tools: ToolDeclaration[];
  maxOutputTokens: number;
  /** Epoch ms: the request is cut (`TIMEOUT`) when it is reached. */
  deadline: number;
};
export type ChatAnswer = { parts: ChatPart[]; finishReason: string; usage: { promptTokens: number | null; outputTokens: number | null } };

export const isFunctionCall = (p: ChatPart): p is FunctionCallPart => typeof (p as FunctionCallPart).functionCall === 'object' && (p as FunctionCallPart).functionCall !== null;
export const isText = (p: ChatPart): p is TextPart => typeof (p as TextPart).text === 'string';

export interface LlmProvider {
  readonly name: 'gemini' | 'mock' | 'off';
  isEnabled(): boolean;
  /** The parsed JSON answer, not validated yet (AiService does that). Throws `SourceError(code)`. */
  generateJson<T>(req: GenerateRequest): Promise<T>;
  /** One vector of 768 numbers per text, in the same order. Throws `SourceError(code)`. */
  embed(texts: string[], kind: EmbedKind): Promise<number[][]>;
  /** One round of a function-calling conversation: the model's parts as received. Throws `SourceError(code)`. */
  chat(req: ChatRequest): Promise<ChatAnswer>;
}
