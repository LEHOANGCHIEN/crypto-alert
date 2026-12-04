import { useTranslation } from 'react-i18next';
import type { ChartState } from '../../shared/api/types';
import { usePublishIdea } from './usePublishIdea';

/** "Publish idea" in the chart toolbar: takes the picture and the state of the chart to `/ideas/new` (AC-COMM-02). */
export function PublishIdeaButton({ screenshot, chartState }: { screenshot: () => HTMLCanvasElement | null; chartState: () => ChartState | null }) {
  const { t } = useTranslation();
  const { publish, disabled } = usePublishIdea(screenshot, chartState);
  return (
    <button
      type="button"
      data-testid="chart-publish"
      aria-label={t('chart.publish.button')}
      title={t('chart.publish.button')}
      disabled={disabled}
      onClick={() => void publish()}
      className="flex h-7 min-w-7 items-center justify-center gap-1.5 whitespace-nowrap rounded-chip text-row font-medium text-text-muted hover:bg-surface-3 hover:text-text disabled:opacity-60 @[40rem]:border @[40rem]:border-border @[40rem]:px-2.5 @[40rem]:text-text"
    >
      <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 10.5v-8M5 5l3-2.8L11 5M2.5 9.5v4h11v-4" />
      </svg>
      <span className="hidden @[40rem]:inline">{t('chart.publish.button')}</span>
    </button>
  );
}
