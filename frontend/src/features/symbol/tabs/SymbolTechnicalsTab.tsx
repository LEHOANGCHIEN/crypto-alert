import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TechGroup, TechnicalsInterval } from '../../../shared/api/types';
import { useFormat } from '../../../shared/format/useFormat';
import { Card } from '../../../shared/ui/Card';
import { SourceUnavailable } from '../../../shared/ui/SourceUnavailable';
import { useSymbolContext } from '../context';
import { IntervalPills } from '../IntervalPills';
import { DEFAULT_TECH_INTERVAL } from '../lib/technicals';
import { useTechnicals } from '../queries';

const ACTION_CLASS = { BUY: 'text-accent', SELL: 'text-down', NEUTRAL: 'text-text-muted' } as const;

function GroupTable({ id, title, group, price }: { id: string; title: string; group: TechGroup; price: (v: number) => string }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const num = (v: number) => (id === 'ma' ? price(v) : fmt.decimal(v, Math.abs(v) >= 1 ? 2 : Math.abs(v) >= 0.01 ? 4 : 6));
  return (
    <Card testId={`tech-table-${id}`} className="overflow-x-auto p-5">
      <h2 className="text-section font-semibold">{title}</h2>
      <p data-testid={`tech-table-${id}-counts`} className="mb-3 text-meta text-text-faint">
        {t('symbol.technicals.counts', { sell: group.sell, neutral: group.neutral, buy: group.buy })}
      </p>
      <table className="w-full min-w-96 text-body">
        <thead>
          <tr className="text-left text-meta uppercase text-text-faint">
            <th className="py-2 pr-3 font-medium">{t('symbol.technicals.name')}</th>
            <th className="py-2 pr-3 font-medium">{t('symbol.technicals.params')}</th>
            <th className="py-2 pr-3 text-right font-medium">{t('symbol.technicals.value')}</th>
            <th className="py-2 text-right font-medium">{t('symbol.technicals.action')}</th>
          </tr>
        </thead>
        <tbody>
          {group.items.map((item) => {
            const key = `${item.name}-${item.params}`;
            return (
              <tr key={key} data-testid={`tech-row-${id}-${key}`} className="border-t border-border">
                <td className="py-2.5 pr-3">{item.name}</td>
                <td data-testid={`tech-params-${id}-${key}`} className="py-2.5 pr-3 font-mono text-text-muted">
                  {item.params}
                </td>
                <td data-testid={`tech-value-${id}-${key}`} className="py-2.5 pr-3 text-right font-mono tabular-nums">
                  {item.value === null ? '—' : num(item.value)}
                </td>
                <td data-testid={`tech-action-${id}-${key}`} data-action={item.action ?? ''} className={`py-2.5 text-right font-medium ${item.action ? ACTION_CLASS[item.action] : 'text-text-faint'}`}>
                  {item.action ? t(`symbol.technicals.actions.${item.action}`) : '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}

/** Technicals tab (AC-SYM-03): oscillators (7 rows) and moving averages (12 rows) with value and translated action. */
export function SymbolTechnicalsTab() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { symbol, info } = useSymbolContext();
  const [interval, setInterval] = useState<TechnicalsInterval>(DEFAULT_TECH_INTERVAL);
  const q = useTechnicals(symbol, interval);
  return (
    <section data-testid="tech-tab" data-interval={interval} className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-site-section font-semibold">{t('symbol.technicals.title')}</h2>
        <IntervalPills value={interval} onChange={setInterval} testId="tech-interval" />
      </div>
      {q.isError ? (
        <SourceUnavailable />
      ) : q.data ? (
        <div data-testid="tech-tables" data-loaded-interval={q.data.interval} className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <GroupTable id="osc" title={t('symbol.technicals.oscillators')} group={q.data.oscillators} price={(v) => fmt.price(v, info.pricePrecision)} />
          <GroupTable id="ma" title={t('symbol.technicals.movingAverages')} group={q.data.movingAverages} price={(v) => fmt.price(v, info.pricePrecision)} />
        </div>
      ) : (
        <p className="text-body text-text-muted">{t('common.loading')}</p>
      )}
    </section>
  );
}
