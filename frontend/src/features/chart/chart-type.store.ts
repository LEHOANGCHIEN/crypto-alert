import { create } from 'zustand';
import { CHART_TYPE_STORAGE_KEY, DEFAULT_CHART_TYPE, parseChartType, type ChartType } from './chart-series';

function load(): ChartType {
  try {
    return parseChartType(localStorage.getItem(CHART_TYPE_STORAGE_KEY));
  } catch {
    return DEFAULT_CHART_TYPE;
  }
}

type Store = {
  type: ChartType;
  setType: (t: ChartType) => void;
  /** Shows another type without saving it (chart of an idea, AC-COMM-03). */
  show: (t: ChartType) => void;
  /** Back to the user's own type. */
  restore: () => void;
};

/** Chart type of this browser (localStorage `crypto-alert.chart-type`). */
export const useChartType = create<Store>((set) => {
  let own = load();
  return {
    type: own,
    show: (type) => set({ type }),
    restore: () => set({ type: own }),
    setType: (type) => {
      own = type;
      try {
        localStorage.setItem(CHART_TYPE_STORAGE_KEY, type);
      } catch {
        /* storage unavailable: the choice applies for this page only */
      }
      set({ type });
    },
  };
});
