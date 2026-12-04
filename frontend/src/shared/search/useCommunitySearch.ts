import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { request } from '../api/http';
import type { CommunitySearch } from '../api/types';
import { COMMUNITY, COMMUNITY_STALE_MS } from '../community/queries';

const DEBOUNCE_MS = 250;
const usable = (q: string): boolean => q.length >= 2 && q.length <= 50;

/** Ideas and people for the search dialog, asked 250 ms after the last key. The answer is the same for every viewer. */
export function useCommunitySearch(query: string): { data?: CommunitySearch; pending: boolean } {
  const q = query.trim().replace(/\s+/g, ' ');
  const [settled, setSettled] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSettled(q), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [q]);
  const search = useQuery({
    queryKey: [COMMUNITY, 'search', settled],
    queryFn: () => request<CommunitySearch>('GET', `/community/search?q=${encodeURIComponent(settled)}`, undefined, { auth: false }),
    enabled: usable(settled),
    staleTime: COMMUNITY_STALE_MS,
    retry: false,
  });
  if (!usable(q)) return { pending: false };
  return q === settled ? { data: search.data, pending: search.isPending } : { pending: true };
}
