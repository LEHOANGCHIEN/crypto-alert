import { useQuery } from '@tanstack/react-query';
import { request } from '../api/http';
import type { Providers } from '../api/types';

/** `GET /auth/providers` (public): which optional sign-in / account-email features the backend has switched on. */
export function useProviders() {
  return useQuery({ queryKey: ['auth', 'providers'], queryFn: () => request<Providers>('GET', '/auth/providers', undefined, { auth: false }), staleTime: 60_000 });
}
