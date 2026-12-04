import { create } from 'zustand';
import type { ChartState } from '../../shared/api/types';
import { useIndicatorSettings } from '../indicators';
import { useChartType } from './chart-type.store';

/** The idea whose chart is on screen; `null` = the user's own settings. */
export const useIdeaView = create<{ id: number | null }>(() => ({ id: null }));

/** Draws the chart like the author of an idea saw it. For this view only: nothing is written to the storage. */
export function openIdeaView(id: number, state: ChartState): void {
  useIndicatorSettings.getState().show(state.indicators);
  useChartType.getState().show(state.chartType);
  useIdeaView.setState({ id });
}

export function closeIdeaView(): void {
  useIndicatorSettings.getState().restore();
  useChartType.getState().restore();
  useIdeaView.setState({ id: null });
}
