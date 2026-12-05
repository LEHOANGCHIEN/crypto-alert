import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '../../shared/api/http';
import { retryUnlessAnswered as retry } from '../../shared/api/queryClient';
import type { NewsArticle, NewsList, NewsSource } from '../../shared/api/types';
import { useAuth } from '../../shared/auth/auth.store';
import { toParams, type NewsFilters } from './lib/filters';

const STALE_MS = 60_000;

/**
 * Pages of `GET /news`. Only a search sends the access token (logged-in users search by meaning), so it waits until the login
 * state is known: a reload of a logged-in user never runs as a guest search first.
 */
export function useNewsList(filters: NewsFilters, limit: number) {
  const status = useAuth((s) => s.status);
  const searching = filters.q !== undefined;
  const query = toParams(filters).toString();
  return useInfiniteQuery({
    queryKey: ['news', 'list', query, limit, searching ? status : 'public'],
    queryFn: ({ pageParam }) => {
      const params = toParams(filters);
      params.set('limit', String(limit));
      if (pageParam) params.set('cursor', pageParam);
      return request<NewsList>('GET', `/news?${params}`, undefined, { auth: searching });
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: !searching || status !== 'loading',
    staleTime: STALE_MS,
    retry,
  });
}

export const useNewsArticle = (id: number | null) =>
  useQuery({ queryKey: ['news', 'article', id], queryFn: () => request<NewsArticle>('GET', `/news/${id}`, undefined, { auth: false }), enabled: id !== null, staleTime: STALE_MS, retry });

export const useNewsSources = () => useQuery({ queryKey: ['news', 'sources'], queryFn: () => request<NewsSource[]>('GET', '/news/sources', undefined, { auth: false }), staleTime: 60 * 60_000, retry });

/**
 * `POST /news/:id/translate` (user). The server translates an article at most once per full text; the answer goes straight into the
 * cached article (with the Vietnamese title it may have set), so the page switches to Vietnamese without loading it again.
 */
export function useTranslateArticle(id: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => request<{ contentHtmlVi: string; titleVi: string | null }>('POST', `/news/${id}/translate`),
    onSuccess: ({ contentHtmlVi, titleVi }) => client.setQueryData<NewsArticle>(['news', 'article', id], (a) => (a ? { ...a, contentHtmlVi, titleVi: titleVi ?? a.titleVi } : a)),
  });
}
