export const RETURN_TO_MAX_LENGTH = 512;

/**
 * Where to go after sign-in (decision 7c2 §1.4): only a relative path of our own site. Must start with `/` but not `//` or `/\`
 * (browsers read those as another host), at most 512 characters, no control characters (a tab or newline would be stripped by the
 * browser and could turn `/<TAB>/evil` into `//evil`). Anything else → `/`.
 */
export function sanitizeReturnTo(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > RETURN_TO_MAX_LENGTH) return '/';
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '/';
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    if (c < 0x20 || c === 0x7f) return '/';
  }
  return value;
}
