import { useQuery } from '@tanstack/react-query';
import { request } from '../../shared/api/http';
import { retryUnlessAnswered as retry } from '../../shared/api/queryClient';
import type { PublicProfile } from '../../shared/api/types';
import { COMMUNITY, COMMUNITY_STALE_MS as staleTime, useViewer } from '../../shared/community/queries';

export function useProfile(username: string | null) {
  const viewer = useViewer();
  return useQuery({ queryKey: [COMMUNITY, 'profile', username, viewer], queryFn: () => request<PublicProfile>('GET', `/users/${username}`), enabled: username !== null && viewer !== null, staleTime, retry });
}
