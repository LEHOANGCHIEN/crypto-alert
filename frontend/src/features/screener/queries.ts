import { useMutation } from '@tanstack/react-query';
import { request } from '../../shared/api/http';
import type { ScreenerQuery } from '../../shared/api/types';

/** `POST /screener/parse` (user): a description in words → the filter values of the URL. Only on the "Lọc" click (one AI call per new text). */
export function useParseScreener() {
  return useMutation({
    mutationFn: (body: { text: string; locale: 'vi' | 'en' }) => request<ScreenerQuery>('POST', '/screener/parse', body),
  });
}
