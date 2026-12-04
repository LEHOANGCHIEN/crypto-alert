import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { request } from '../../shared/api/http';
import { retryUnlessAnswered as retry } from '../../shared/api/queryClient';
import type { CommentThread, IdeaCard, Mind, ModerationItem, Page, ProfileCard, PublicProfile, TargetType, Votes, VoteSide } from '../../shared/api/types';
import { COMMUNITY, COMMUNITY_STALE_MS as staleTime, useViewer } from '../../shared/community/queries';
import { errorText } from '../../shared/i18n/errorText';
import { toast } from '../../shared/ui/toast';
import { requestParams, type FeedQuery } from './lib/feed';

export type PostType = 'idea' | 'mind';
const PAGE_SIZE = 20;

type PageOptions = { limit?: number; enabled?: boolean };
/** Cursor-paged list. `key` is everything but the viewer, who is always the last part. */
function usePages<T>(key: readonly unknown[], path: string, params = new URLSearchParams(), { limit = PAGE_SIZE, enabled = true }: PageOptions = {}) {
  const viewer = useViewer();
  return useInfiniteQuery({
    queryKey: [COMMUNITY, ...key, viewer],
    queryFn: ({ pageParam }) => {
      const query = new URLSearchParams(params);
      query.set('limit', String(limit));
      if (pageParam) query.set('cursor', pageParam);
      return request<Page<T>>('GET', `${path}?${query}`);
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: enabled && viewer !== null,
    staleTime,
    retry,
  });
}

export const useIdeas = (q: FeedQuery, options: PageOptions = {}) => usePages<IdeaCard>(['ideas', requestParams(q).toString(), options.limit ?? PAGE_SIZE], '/ideas', requestParams(q), options);
export const useMinds = (q: FeedQuery) => usePages<Mind>(['minds', requestParams(q).toString()], '/minds', requestParams(q));
export const useComments = (type: PostType, id: number) => usePages<CommentThread>(['comments', type, id], `/${type}s/${id}/comments`);
export const usePeople = (username: string, side: 'followers' | 'following') => usePages<ProfileCard>(['people', username, side], `/users/${username}/${side}`);

export const useModerationQueue = () => usePages<ModerationItem>(['moderation'], '/admin/moderation');

export function useMind(id: number | null) {
  const viewer = useViewer();
  return useQuery({ queryKey: [COMMUNITY, 'mind', id, viewer], queryFn: () => request<Mind>('GET', `/minds/${id}`), enabled: id !== null && viewer !== null, staleTime, retry });
}

export function useProfile(username: string | null) {
  const viewer = useViewer();
  return useQuery({ queryKey: [COMMUNITY, 'profile', username, viewer], queryFn: () => request<PublicProfile>('GET', `/users/${username}`), enabled: username !== null && viewer !== null, staleTime, retry });
}

/** After anything was written: every community answer on screen is asked again. */
export const refreshCommunity = (client: QueryClient): Promise<void> => client.invalidateQueries({ queryKey: [COMMUNITY] });

/** Puts new values of one idea or mind into its page and into every list that shows it. */
function patchPost(client: QueryClient, type: PostType, id: number, patch: Partial<Mind>): void {
  client.setQueriesData<object>({ queryKey: [COMMUNITY, type, id] }, (old) => old && { ...old, ...patch });
  client.setQueriesData<InfiniteData<Page<{ id: number }>>>({ queryKey: [COMMUNITY, `${type}s`] }, (old) => old && { ...old, pages: old.pages.map((p) => ({ ...p, items: p.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) })) });
}

export function useLike(type: PostType, id: number) {
  const { t } = useTranslation();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (like: boolean) => request<{ liked: boolean; likeCount: number }>(like ? 'PUT' : 'DELETE', `/${type}s/${id}/like`),
    onSuccess: ({ liked, likeCount }) => patchPost(client, type, id, { likedByMe: liked, likeCount }),
    onError: (e) => toast.error(errorText(t, e)),
  });
}

/** An admin restores or removes an item; both close its reports. */
export function useDecision(type: TargetType, id: number) {
  const { t } = useTranslation();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (action: 'restore' | 'remove') => request('POST', `/admin/moderation/${type}/${id}`, { action }),
    onSuccess: (_, action) => {
      toast.success(t(action === 'restore' ? 'community.moderation.restored' : 'community.moderation.removed'));
      return refreshCommunity(client);
    },
    onError: (e) => toast.error(errorText(t, e)),
  });
}

export function useFollow(username: string) {
  const { t } = useTranslation();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (follow: boolean) => request<{ following: boolean; followers: number }>(follow ? 'PUT' : 'DELETE', `/users/${username}/follow`),
    onSuccess: ({ following, followers }) => {
      client.setQueriesData<PublicProfile>({ queryKey: [COMMUNITY, 'profile', username] }, (old) => old && { ...old, followedByMe: following, followers });
      // Lists of people, the other profile and the "following" feeds.
      void refreshCommunity(client);
    },
    onError: (e) => toast.error(errorText(t, e)),
  });
}

export function useVotes(symbol: string) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const viewer = useViewer();
  const queryKey = [COMMUNITY, 'votes', symbol, viewer];
  const votes = useQuery({ queryKey, queryFn: () => request<Votes>('GET', `/symbols/${symbol}/votes`), enabled: viewer !== null, staleTime, retry });
  const vote = useMutation({
    /** `null` takes the vote of today back. */
    mutationFn: (side: VoteSide | null) => (side ? request<Votes>('PUT', `/symbols/${symbol}/vote`, { side }) : request<Votes>('DELETE', `/symbols/${symbol}/vote`)),
    onSuccess: (next) => client.setQueryData(queryKey, next),
    onError: (e) => toast.error(errorText(t, e)),
  });
  return { votes, vote };
}
