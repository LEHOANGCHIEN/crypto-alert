import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './http';

/** One retry, but not after a 4xx: that is an answer (unknown item, too many requests), not a transient failure. */
export const retryUnlessAnswered = (failures: number, e: unknown): boolean => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && failures < 1;

/** The app's single TanStack Query client (also used by the socket client to refresh data after a reconnect). */
export const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } });
