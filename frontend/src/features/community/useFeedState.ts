import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useViewer } from '../../shared/community/queries';
import { KEEP_SCROLL } from '../../shared/nav/keepScroll';
import { feedParams, parseFeed, type Sort } from './lib/feed';

/** Tab and coin of a feed, kept in the URL. The tab "Following" exists only for logged-in users. */
export function useFeedState(all: readonly Sort[]) {
  const [params, setParams] = useSearchParams();
  const viewer = useViewer();
  const sorts = useMemo(() => (viewer ? all : all.filter((s) => s !== 'following')), [all, viewer]);
  // While the session is restored nothing is asked yet, so the tab of a logged-in user is not judged as a guest's.
  const state = useMemo(() => parseFeed(params, viewer === null ? all : sorts), [params, viewer, all, sorts]);
  return { sorts, state, query: { sort: state.sort, ...(state.coin && { symbol: state.coin }) }, go: (next: { sort: Sort; coin?: string }) => setParams(feedParams(next), { state: KEEP_SCROLL }) };
}
