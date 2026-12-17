import { useQuery } from '@tanstack/react-query';
import { request } from '../api/http';

/** `GET /auth/demo` (public): whether the backend offers the demo account. */
export function useDemoAccount() {
  return useQuery({ queryKey: ['auth', 'demo'], queryFn: () => request<{ enabled: boolean }>('GET', '/auth/demo', undefined, { auth: false }), staleTime: 60_000 });
}
