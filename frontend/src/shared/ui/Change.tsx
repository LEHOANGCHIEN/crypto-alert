import { priceDirection } from '../format';
import { useFormat } from '../format/useFormat';

const CLASS = { up: 'text-up', down: 'text-down', flat: 'text-text-muted' } as const;

/** Signed percent colored by price direction (AC-MKT-04): up green, down red, flat neutral; `null` → "—". */
export function Change({ value, testId, className = '' }: { value: number | null | undefined; testId?: string; className?: string }) {
  const fmt = useFormat();
  if (value === null || value === undefined) return <span data-testid={testId} className={`font-mono text-text-muted ${className}`}>—</span>;
  const dir = priceDirection(value);
  return (
    <span data-testid={testId} data-direction={dir} data-value={value} className={`font-mono ${CLASS[dir]} ${className}`}>
      {fmt.percent(value)}
    </span>
  );
}
