/** The categorical tokens (ARCHITECTURE §11.2) that differ from each other and are not a price colour. */
const COLORS = ['bg-ind-1', 'bg-ind-2', 'bg-ind-3', 'bg-ind-macd', 'bg-ind-signal'] as const;

export function avatarColor(username: string): (typeof COLORS)[number] {
  let hash = 0;
  for (const c of username) hash = (hash * 31 + c.charCodeAt(0)) % 1_000_003;
  return COLORS[hash % COLORS.length];
}
