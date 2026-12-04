import { useQuery } from '@tanstack/react-query';
import { request } from '../../shared/api/http';
import { retryUnlessAnswered as retry } from '../../shared/api/queryClient';
import type { PublicProfile } from '../../shared/api/types';
import { useAuth } from '../../shared/auth/auth.store';

const STALE_MS = 30_000;

/**
 * Who is looking: `null` while the session is being restored. Answers contain "liked by me" and hidden own posts, so the viewer is
 * part of every community key and nothing is asked before the login state is known.
 */
export const useViewer = (): string | null => useAuth((s) => (s.status === 'loading' ? null : (s.user?.username ?? '')));

/** Every community query starts with this key. */
export const COMMUNITY = 'community';

export function useProfile(username: string | null) {
  const viewer = useViewer();
  return useQuery({
    queryKey: [COMMUNITY, 'profile', username, viewer],
    queryFn: () => request<PublicProfile>('GET', `/users/${username}`),
    enabled: username !== null && viewer !== null,
    staleTime: STALE_MS,
    retry,
  });
}
