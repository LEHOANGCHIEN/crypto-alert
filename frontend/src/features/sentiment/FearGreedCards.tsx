import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useFormat } from '../../shared/format/useFormat';
import { Card } from '../../shared/ui/Card';
import { Gauge } from '../../shared/ui/Gauge';
import { Pill } from '../../shared/ui/Pill';
import { SourceUnavailable } from '../../shared/ui/SourceUnavailable';
import { UpdatedAt } from '../../shared/ui/UpdatedAt';
import { BreakdownChart, type BreakdownMode } from '../catalog/BreakdownChart';
import { useFearGreed, useGlobalHistory } from '../catalog/queries';
import { FearGreedChart } from './FearGreedChart';

/** Fear & Greed gauge: value, needle, translated class, "Yesterday n · Last week n" (AC-OVW-07). */
export function FearGreedGaugeCard() {
  const { t } = useTranslation();
  const q = useFearGreed(30);
  const d = q.data;
  return (
    <Card testId="fg-card" className="flex flex-col items-center gap-3 p-5">
      <span className="self-start text-body text-text-muted">{t('sentiment.title')}</span>
      {q.isError ? (
        <SourceUnavailable className="w-full" />
      ) : d ? (
        <>
          <Gauge value={d.current.value} />
          <span data-testid="fg-value" className="font-mono text-price font-semibold text-text">{d.current.value}</span>
          <span data-testid="fg-class" data-class={d.current.classification} className="text-section font-medium text-text">{t(`sentiment.class.${d.current.classification}`)}</span>
          <span data-testid="fg-compare" className="text-meta text-text-faint">
            {t('sentiment.yesterday')} <span data-testid="fg-yesterday">{d.yesterday ?? '—'}</span> · {t('sentiment.lastWeek')} <span data-testid="fg-lastweek">{d.lastWeek ?? '—'}</span>
          </span>
          <UpdatedAt source="sentiment" />
        </>
      ) : null}
    </Card>
  );
}

/** "Fear & Greed — 30 days" line chart with the current value and class (AC-OVW-06). */
export function FearGreedChartCard() {
  const { t } = useTranslation();
  const q = useFearGreed(30);
  const d = q.data;
  return (
    <Card testId="fg-chart-card" className="flex flex-col gap-3 p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-section font-semibold text-text">{t('sentiment.chartTitle')}</h3>
        {d && (
          <span className="flex items-baseline gap-2">
            <span data-testid="fg-chart-class" className="text-body text-text-muted">{t(`sentiment.class.${d.current.classification}`)}</span>
            <span data-testid="fg-chart-value" className="font-mono text-price font-semibold text-text">{d.current.value}</span>
          </span>
        )}
      </div>
      <div className="relative h-60 w-full">
        {q.isError ? <SourceUnavailable className="h-full" /> : d ? <FearGreedChart history={d.history} /> : null}
      </div>
      <div className="flex justify-between text-meta text-text-faint">
        <span>{t('sentiment.extremeFearAt')}</span>
        <span>{t('sentiment.extremeGreedAt')}</span>
      </div>
      <UpdatedAt source="sentiment" />
    </Card>
  );
}

/** Market cap breakdown: Total / Excluding BTC / Altcoins over the 1M history (AC-OVW-06). */
export function BreakdownCard() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const [mode, setMode] = useState<BreakdownMode>('total');
  const q = useGlobalHistory('1M');
  const modes: BreakdownMode[] = ['total', 'exBtc', 'alts'];
  return (
    <Card testId="breakdown-card" className="flex flex-col gap-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-section font-semibold text-text">{t('catalog.breakdown')}</h3>
        <div role="tablist" aria-label={t('catalog.breakdown')} className="flex gap-2">
          {modes.map((m) => (
            <Pill key={m} testId={`breakdown-mode-${m}`} active={mode === m} onClick={() => setMode(m)}>
              {t(`catalog.breakdownModes.${m}`)}
            </Pill>
          ))}
        </div>
      </div>
      <div className="relative h-60 w-full">
        {q.isError ? (
          <SourceUnavailable className="h-full" />
        ) : q.isSuccess && q.data.length < 2 ? (
          <p data-testid="breakdown-collecting" className="flex h-full items-center justify-center text-center text-body text-text-muted">
            {t('catalog.collecting', { date: q.data.length === 0 ? '—' : fmt.date(q.data[0].t) })}
          </p>
        ) : q.data ? (
          <BreakdownChart points={q.data} mode={mode} />
        ) : null}
      </div>
      <UpdatedAt source="catalog" />
    </Card>
  );
}
