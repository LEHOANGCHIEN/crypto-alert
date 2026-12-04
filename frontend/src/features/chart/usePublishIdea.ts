import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import type { ChartState } from '../../shared/api/types';
import { useAuth } from '../../shared/auth/auth.store';
import { useIdeaDraft } from '../../shared/community/idea-draft.store';
import { toast } from '../../shared/ui/toast';
import { captureChart } from './lib/capture';

/**
 * Capture of the chart for a new idea (AC-COMM-02): picture + chart state into the draft store, then `/ideas/new`. Guests log in
 * first and come back to this chart. `?publish=1` is removed from this history entry before leaving, so "back" shows a plain chart.
 */
export function usePublishIdea(screenshot: () => HTMLCanvasElement | null, chartState: () => ChartState | null) {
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
    const params = new URLSearchParams(location.search);
    if (params.has('publish')) {
      params.delete('publish');
      const rest = params.toString();
      await navigate(`${location.pathname}${rest ? `?${rest}` : ''}`, { replace: true });
    }
    return navigate('/ideas/new');
  };

  return { publish, busy, disabled: busy || status === 'loading' };
}
