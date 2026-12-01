import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { TechGroup, TechnicalsInterval } from '../../shared/api/types';
import { Card } from '../../shared/ui/Card';
import { SourceUnavailable } from '../../shared/ui/SourceUnavailable';
import { IntervalPills } from './IntervalPills';
import { DEFAULT_TECH_INTERVAL } from './lib/technicals';
import { useTechnicals } from './queries';
import { RatingGauge } from './RatingGauge';

function GaugeCard({ id, title, group }: { id: string; title: string; group: TechGroup }) {
  const { t } = useTranslation();
  return (
    <div data-testid={`tech-gauge-${id}`} className="flex flex-col items-center gap-1">
      <RatingGauge score={group.score} rating={group.rating} testId={`tech-gauge-${id}-svg`} />
      <span className="text-body text-text-muted">{title}</span>
      <span data-testid={`tech-gauge-${id}-label`} className="text-section font-semibold text-text">
        {group.rating ? t(`screener.rating.${group.rating}`) : '—'}
      </span>
      <span data-testid={`tech-gauge-${id}-counts`} className="text-meta text-text-faint">
        {t('symbol.technicals.counts', { sell: group.sell, neutral: group.neutral, buy: group.buy })}
      </span>
    </div>
  );
}

/** "Technicals" section of the overview (AC-SYM-02): three gauges (oscillators · summary · moving averages) and the interval pills. */
export function TechnicalsSummary({ symbol }: { symbol: string }) {
  const { t } = useTranslation();
  const [interval, setInterval] = useState<TechnicalsInterval>(DEFAULT_TECH_INTERVAL);
  const q = useTechnicals(symbol, interval);
  return (
    <section data-testid="tech-summary" data-interval={interval} aria-label={t('symbol.technicals.title')} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-site-section font-semibold">
          <Link to={`/symbols/${symbol}/technicals`} className="hover:text-accent">
            {t('symbol.technicals.title')} ›
          </Link>
        </h2>
        <IntervalPills value={interval} onChange={setInterval} testId="tech-interval" />
      </div>
      <Card className="p-5">
        {q.isError ? (
          <SourceUnavailable />
        ) : q.data ? (
          <div data-testid="tech-gauges" data-loaded-interval={q.data.interval} className="grid grid-cols-1 gap-6 sm:grid-cols-3">
            <GaugeCard id="oscillators" title={t('symbol.technicals.oscillators')} group={q.data.oscillators} />
            <GaugeCard id="summary" title={t('symbol.technicals.summary')} group={q.data.summary} />
            <GaugeCard id="movingAverages" title={t('symbol.technicals.movingAverages')} group={q.data.movingAverages} />
          </div>
        ) : (
          <p className="text-body text-text-muted">{t('common.loading')}</p>
        )}
      </Card>
      <Link to={`/symbols/${symbol}/technicals`} data-testid="tech-details-link" className="self-start rounded-chip border border-border px-3 py-1.5 text-body text-text hover:bg-surface-2">
        {t('symbol.technicals.details')}
      </Link>
    </section>
  );
}
