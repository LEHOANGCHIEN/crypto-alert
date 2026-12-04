import { useCallback, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Idea, Interval } from '../../shared/api/types';
import { parseId, useIdea } from '../../shared/community/queries';
import { closeIdeaView, openIdeaView, useIdeaView } from './idea-view.store';
import { INTERVALS, parseInterval } from './TimeframeBar';
import { useChartInterval } from './useChartInterval';

/**
 * `?idea=<id>` (AC-COMM-03): the chart takes interval, type, indicators and visible range of that idea for this view only. Picking
 * another pair or leaving the page gives the user's own settings back. An idea that is missing, hidden or about another pair is
 * dropped from the address and the chart is the normal one.
 */
export function useIdeaChart(symbol: string): { idea: Idea | null; waiting: boolean; interval: Interval; restore: () => void } {
  const [params, setParams] = useSearchParams();
  const own = useChartInterval();
  const raw = params.get('idea');
  const id = parseId(raw);
  const query = useIdea(id);
  const idea = query.data && query.data.symbol === symbol && INTERVALS.includes(query.data.interval as Interval) ? query.data : null;
  const unusable = raw !== null && !idea && (id === null || query.isError || query.isSuccess);
  const shown = useIdeaView((s) => s.id);

  const restore = useCallback(
    () =>
      setParams(
        (p) => {
          const next = new URLSearchParams(p);
          next.delete('idea');
          next.delete('tf');
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  useEffect(() => {
    if (unusable) restore();
  }, [unusable, restore]);

  const ideaId = idea?.id;
  const state = idea?.chartState;
  useEffect(() => {
    if (ideaId === undefined || state === undefined) return;
    openIdeaView(ideaId, state);
    return closeIdeaView;
  }, [ideaId, state]);

  return { idea, waiting: raw !== null && shown !== id, interval: idea ? parseInterval(params.get('tf'), idea.interval as Interval) : own, restore };
}
