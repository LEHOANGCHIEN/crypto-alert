import { SourceError } from '../sources/source.types';
import { EMBEDDING_DIMENSIONS } from './llm-provider.interface';

export const INVALID_RESPONSE = 'INVALID_RESPONSE';

/** The answer text of a model as JSON; anything else is an unusable answer. Shared by the real and the mock provider. */
export function parseLlmJson<T>(text: string): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new SourceError(INVALID_RESPONSE);
  }
}

/** Same number of vectors as texts, each with exactly 768 finite numbers that are not all zero (cosine needs a length). */
export function assertEmbeddings(vectors: unknown, count: number): number[][] {
  const ok =
    Array.isArray(vectors) &&
    vectors.length === count &&
    vectors.every(
      (v) => Array.isArray(v) && v.length === EMBEDDING_DIMENSIONS && v.every((x) => typeof x === 'number' && Number.isFinite(x)) && v.some((x) => x !== 0),
    );
  if (!ok) throw new SourceError(INVALID_RESPONSE);
  return vectors as number[][];
}
