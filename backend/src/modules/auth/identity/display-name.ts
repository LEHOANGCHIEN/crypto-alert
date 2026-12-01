const MAX = 50;
const MIN = 2;

/** Trim, then cut to 50 characters (code points, like the VARCHAR(50) column), then trim again. */
const cut = (s: string): string => Array.from(s.trim()).slice(0, MAX).join('').trim();

/**
 * Display name of a new Google account (decision 7c2 §1.3): Google `name` trimmed and cut to 50; if shorter than 2 characters the
 * email local part cut to 50; if still shorter than 2, `User`.
 */
export function displayNameFor(name: string | null, email: string): string {
  const fromName = cut(name ?? '');
  if (Array.from(fromName).length >= MIN) return fromName;
  const fromEmail = cut(email.split('@')[0] ?? '');
  if (Array.from(fromEmail).length >= MIN) return fromEmail;
  return 'User';
}
