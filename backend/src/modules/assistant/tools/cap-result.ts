/** Decision §3: every tool result is JSON of at most 8,000 characters; lists are cut, never a field mid-string. */
export const TOOL_RESULT_MAX_CHARS = 8_000;

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

/** The longest non-empty array anywhere in `v` (the one to shorten first), or null. */
function longestArray(v: Json): Json[] | null {
  let best: Json[] | null = null;
  const visit = (x: Json): void => {
    if (Array.isArray(x)) {
      if (x.length > 0 && (best === null || x.length > best.length)) best = x;
      x.forEach(visit);
    } else if (x !== null && typeof x === 'object') Object.values(x).forEach(visit);
  };
  visit(v);
  return best;
}

/**
 * Removes items from the end of the longest list until the JSON fits, and marks the result `truncated: true`. A result that still
 * does not fit without any list (never expected: every tool result is a few short fields plus lists) becomes `RESULT_TOO_LARGE`.
 */
export function capResult(result: Record<string, unknown>, max = TOOL_RESULT_MAX_CHARS): Record<string, unknown> {
  if (JSON.stringify(result).length <= max) return result;
  const copy = { ...(JSON.parse(JSON.stringify(result)) as Record<string, Json>), truncated: true };
  for (;;) {
    if (JSON.stringify(copy).length <= max) return copy;
    const list = longestArray(copy);
    if (list === null) return { ok: false, code: 'RESULT_TOO_LARGE', at: typeof result.at === 'string' ? result.at : null };
    list.pop();
  }
}
