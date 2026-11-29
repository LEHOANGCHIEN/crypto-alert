import { CoinAvatar } from './CoinAvatar';

/** Letter avatar + name + muted symbol (no external images: the browser never loads anything from other hosts). */
export function CoinLabel({ baseAsset, name, symbol, testId }: { baseAsset: string; name: string | null; symbol: string; testId?: string }) {
  return (
    <span data-testid={testId} className="flex min-w-0 items-center gap-3">
      <CoinAvatar baseAsset={baseAsset} />
      <span className="flex min-w-0 items-baseline gap-2">
        <span className="truncate font-semibold text-text">{symbol}</span>
        {name && <span className="hidden truncate text-text-muted sm:inline">{name}</span>}
      </span>
    </span>
  );
}
