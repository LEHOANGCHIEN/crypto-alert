import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import type { ChartState } from '../../shared/api/types';
import { useAuth } from '../../shared/auth/auth.store';
import { useIdeaDraft } from '../../shared/community/idea-draft.store';
import { toast } from '../../shared/ui/toast';
import { captureChart } from './lib/capture';

/** "Publish idea": takes the picture and the state of the chart to `/ideas/new`; guests log in first and come back here (AC-COMM-02). */
export function PublishIdeaButton({ screenshot, chartState }: { screenshot: () => HTMLCanvasElement | null; chartState: () => ChartState | null }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const status = useAuth((s) => s.status);
  const start = useIdeaDraft((s) => s.start);
  const [busy, setBusy] = useState(false);

  const publish = async () => {
    if (status === 'guest') return navigate('/login', { state: { from: `${location.pathname}${location.search}` } });
    const canvas = screenshot();
    const state = chartState();
    if (!canvas || !state) return toast.error(t('chart.publish.failed'));
    setBusy(true);
    const image = await captureChart(canvas);
    setBusy(false);
    if (image === null) return toast.error(t('chart.publish.failed'));
    if (image === 'too-large') return toast.error(t('chart.publish.tooLarge'));
    start(image, state);
    return navigate('/ideas/new');
  };

  return (
    <button
      type="button"
      data-testid="chart-publish"
      aria-label={t('chart.publish.button')}
      title={t('chart.publish.button')}
      disabled={busy || status === 'loading'}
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
