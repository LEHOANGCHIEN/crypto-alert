import { useQuery } from '@tanstack/react-query';
import { request } from '../api/http';
import { retryUnlessAnswered as retry } from '../api/queryClient';
import type { Idea } from '../api/types';
import { useAuth } from '../auth/auth.store';

export const COMMUNITY_STALE_MS = 30_000;

/** Every community query key starts with this. */
export const COMMUNITY = 'community';

/**
 * Who is looking: `null` while the session is being restored, '' for a guest. Answers contain "liked by me" and the viewer's own hidden
 * posts, so the viewer is part of every community key and nothing is asked before the login state is known.
 */
export const useViewer = (): string | null => useAuth((s) => (s.status === 'loading' ? null : (s.user?.username ?? '')));

const MAX_ID = 2_147_483_647;
/** Id of an address or a query parameter; `null` for anything that cannot exist. */
export const parseId = (raw: string | null | undefined): number | null => (raw && /^[1-9]\d{0,9}$/.test(raw) && Number(raw) <= MAX_ID ? Number(raw) : null);

export const ideaKey = (id: number | null, viewer: string | null) => [COMMUNITY, 'idea', id, viewer] as const;

export function useIdea(id: number | null) {
  const viewer = useViewer();
  return useQuery({ queryKey: ideaKey(id, viewer), queryFn: () => request<Idea>('GET', `/ideas/${id}`), enabled: id !== null && viewer !== null, staleTime: COMMUNITY_STALE_MS, retry });
}
