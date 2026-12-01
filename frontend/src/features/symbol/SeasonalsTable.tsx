import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { heatBucket, type HeatBucket } from '../heatmap';
import { useFormat } from '../../shared/format/useFormat';
import { Card } from '../../shared/ui/Card';
import { SourceUnavailable } from '../../shared/ui/SourceUnavailable';
import { useSeasonals } from './queries';

const BUCKET_CLASS: Record<HeatBucket, string> = {
  'down-3': 'bg-heat-down-3',
  'down-2': 'bg-heat-down-2',
  'down-1': 'bg-heat-down-1',
  neutral: 'bg-heat-neutral',
  'up-1': 'bg-heat-up-1',
  'up-2': 'bg-heat-up-2',
  'up-3': 'bg-heat-up-3',
};
const MONTHS = Array.from({ length: 12 }, (_, i) => i);
const CELL = 'min-w-14 px-1.5 py-2 text-center font-mono text-meta tabular-nums';

/**
 * Year × month table of monthly returns in % (AC-SYM-06): cell color = the heat bucket of AC-HEAT-01 by value (text on it keeps
 * ≥ 4.5:1 contrast like the heatmap tiles), the month in progress is marked partial, future months are "—".
 * `extended` (the Seasonals tab) adds the rows "Average" and "Positive months %".
 */
export function SeasonalsTable({ symbol, extended }: { symbol: string; extended: boolean }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const q = useSeasonals(symbol);
  return (
    <section data-testid="seasonals" aria-label={t('symbol.seasonals.title')} className="flex flex-col gap-3">
      <h2 className="text-site-section font-semibold">
        {extended ? (
          t('symbol.seasonals.title')
        ) : (
          <Link to={`/symbols/${symbol}/seasonals`} className="hover:text-accent">
            {t('symbol.seasonals.title')} ›
          </Link>
        )}
      </h2>
      <Card className="overflow-x-auto p-4">
        {q.isError ? (
          <SourceUnavailable />
        ) : !q.data ? (
          <p className="text-body text-text-muted">{t('common.loading')}</p>
        ) : q.data.years.length === 0 ? (
          <p className="text-body text-text-muted">{t('symbol.seasonals.none')}</p>
        ) : (
          <table data-testid="seasonals-table" className="w-full border-separate border-spacing-1 text-body">
            <thead>
              <tr className="text-meta text-text-faint">
                <th className="px-1.5 text-left font-medium">{t('symbol.seasonals.year')}</th>
                {MONTHS.map((m) => (
                  <th key={m} className="font-medium">
                    {t(`symbol.seasonals.months.${m + 1}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {q.data.years.map((y) => (
                <tr key={y.year} data-testid={`seas-row-${y.year}`}>
                  <th className="px-1.5 text-left font-mono text-body font-medium">{y.year}</th>
                  {MONTHS.map((m) => {
                    const v = y.months[m];
                    return (
                      <td
                        key={m}
                        data-testid={`seas-cell-${y.year}-${m + 1}`}
                        data-value={v ?? ''}
                        data-bucket={v === null ? '' : heatBucket(v)}
                        data-partial={String(y.partialMonth === m)}
                        title={y.partialMonth === m ? t('symbol.seasonals.partial') : undefined}
                        className={`${CELL} rounded-input ${v === null ? 'text-text-faint' : `text-text ${BUCKET_CLASS[heatBucket(v)]}`} ${y.partialMonth === m ? 'outline-dashed outline-1 outline-text-muted' : ''}`}
                      >
                        {v === null ? '—' : fmt.percent(v)}
                        {y.partialMonth === m && <span aria-hidden="true">*</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {extended && (
                <>
                  <tr data-testid="seas-average">
                    <th className="px-1.5 text-left text-meta font-medium text-text-muted">{t('symbol.seasonals.average')}</th>
                    {MONTHS.map((m) => {
                      const v = q.data.average[m];
                      return (
                        <td key={m} data-testid={`seas-avg-${m + 1}`} data-value={v ?? ''} className={`${CELL} ${v === null ? 'text-text-faint' : 'text-text'}`}>
                          {v === null ? '—' : fmt.percent(v)}
                        </td>
                      );
                    })}
                  </tr>
                  <tr data-testid="seas-positive">
                    <th className="px-1.5 text-left text-meta font-medium text-text-muted">{t('symbol.seasonals.positive')}</th>
                    {MONTHS.map((m) => {
                      const v = q.data.positiveShare[m];
                      return (
                        <td key={m} data-testid={`seas-pos-${m + 1}`} data-value={v ?? ''} className={`${CELL} ${v === null ? 'text-text-faint' : 'text-text'}`}>
                          {v === null ? '—' : `${fmt.decimal(v, 0)}%`}
                        </td>
                      );
                    })}
                  </tr>
                </>
              )}
            </tbody>
          </table>
        )}
        <p className="mt-2 text-meta text-text-faint">{t('symbol.seasonals.note')}</p>
      </Card>
    </section>
  );
}
