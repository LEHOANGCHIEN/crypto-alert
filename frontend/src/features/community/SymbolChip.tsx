import { Link } from 'react-router-dom';

/** The pair of an idea or a mind; opens its page. */
export function SymbolChip({ symbol }: { symbol: string }) {
  return (
    <Link to={`/symbols/${symbol}`} data-testid="community-symbol" className="whitespace-nowrap rounded-chip border border-border bg-surface-2 px-2 py-0.5 font-mono text-meta font-medium text-text hover:bg-surface-3">
      {symbol}
    </Link>
  );
}
