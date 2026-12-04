import { create } from 'zustand';
import type { ChartState } from '../api/types';

export type IdeaDraft = { image: Blob; /** object URL of `image` for the preview */ previewUrl: string; chartState: ChartState };

/**
 * The chart that is about to be published, from the "Publish idea" button to `/ideas/new`. In memory only: after a reload there is
 * nothing to publish and the page points back to the chart (AC-COMM-02).
 */
export const useIdeaDraft = create<{ draft: IdeaDraft | null; start: (image: Blob, chartState: ChartState) => void; discard: () => void }>((set, get) => {
  const drop = () => {
    const url = get().draft?.previewUrl;
    if (url) URL.revokeObjectURL(url);
  };
  return {
    draft: null,
    start: (image, chartState) => {
      drop();
      set({ draft: { image, previewUrl: URL.createObjectURL(image), chartState } });
    },
    discard: () => {
      drop();
      set({ draft: null });
    },
  };
});
