import { useTranslation } from 'react-i18next';
import { useFormat } from '../format/useFormat';

/** BTC / ETH / Others dominance bar: segment widths are proportional to the shares (Others = 100 − BTC − ETH) — AC-OVW-03. */
export function DominanceBar({ btc, eth }: { btc: number; eth: number }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const others = Math.max(0, 100 - btc - eth);
  const parts = [
    { id: 'btc', label: 'BTC', value: btc, color: 'bg-ind-1' },
    { id: 'eth', label: 'ETH', value: eth, color: 'bg-ind-2' },
    { id: 'others', label: t('catalog.others'), value: others, color: 'bg-surface-3' },
  ];
  return (
    <div data-testid="dominance" className="flex flex-col gap-3">
      <div data-testid="dominance-bar" className="flex h-2 w-full overflow-hidden rounded-full bg-surface-2">
        {parts.map((p) => (
          <div key={p.id} data-testid={`dominance-seg-${p.id}`} data-value={p.value} style={{ width: `${p.value}%` }} className={p.color} />
        ))}
      </div>
      <div className="flex justify-between font-mono text-body text-text">
        {parts.map((p) => (
          <span key={p.id} data-testid={`dominance-label-${p.id}`}>
            <span className="text-text-muted">{p.label}</span> <span className="font-medium">{fmt.decimal(p.value, 1)}%</span>
          </span>
        ))}
      </div>
    </div>
  );
}
