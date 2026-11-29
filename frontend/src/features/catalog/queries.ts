import { useQuery } from '@tanstack/react-query';
import { ApiError, request } from '../../shared/api/http';
import type { CatalogCoin, DerivativesSummary, FearGreed, GlobalHistoryPoint, GlobalMarket, Health, ScreenerRow, TrendingCoin } from '../../shared/api/types';

/** Catalog, sentiment, derivatives and screener refetch every 60 s; live prices come from the tickers store (docs/ARCHITECTURE §3.5). */
export const REFRESH_MS = 60_000;

/** A missing source (`SOURCE_UNAVAILABLE`) is an answer, not a transient failure: no retries. */
const noRetryOnSource = (failures: number, error: unknown): boolean => !(error instanceof ApiError && error.code === 'SOURCE_UNAVAILABLE') && failures < 1;

const pub = <T,>(path: string) => request<T>('GET', path, undefined, { auth: false });

export type HistoryRange = '1D' | '1W' | '1M' | 'ALL';

export const useGlobal = () =>
  useQuery({ queryKey: ['catalog', 'global'], queryFn: () => pub<GlobalMarket>('/catalog/global'), refetchInterval: REFRESH_MS, retry: noRetryOnSource });

export const useGlobalHistory = (range: HistoryRange) =>
  useQuery({
    queryKey: ['catalog', 'history', range],
    queryFn: () => pub<GlobalHistoryPoint[]>(`/catalog/global/history?range=${range}`),
    refetchInterval: REFRESH_MS,
    retry: noRetryOnSource,
  });

export const useCatalogCoins = (limit: number) =>
  useQuery({ queryKey: ['catalog', 'coins', limit], queryFn: () => pub<CatalogCoin[]>(`/catalog/coins?limit=${limit}`), refetchInterval: REFRESH_MS, retry: noRetryOnSource });

export const useTrending = () =>
  useQuery({ queryKey: ['catalog', 'trending'], queryFn: () => pub<TrendingCoin[]>('/catalog/trending'), refetchInterval: REFRESH_MS, retry: noRetryOnSource });

export const useFearGreed = (days: number) =>
  useQuery({ queryKey: ['sentiment', 'fear-greed', days], queryFn: () => pub<FearGreed>(`/sentiment/fear-greed?days=${days}`), refetchInterval: REFRESH_MS, retry: noRetryOnSource });

export const useDerivatives = () =>
  useQuery({ queryKey: ['derivatives', 'summary'], queryFn: () => pub<DerivativesSummary>('/derivatives/summary'), refetchInterval: REFRESH_MS, retry: noRetryOnSource });

export const useScreener = () =>
  useQuery({
    queryKey: ['screener'],
    queryFn: () => pub<{ rows: ScreenerRow[]; updatedAt: string }>('/screener'),
    refetchInterval: REFRESH_MS,
    retry: noRetryOnSource,
  });

/** `/health` (shared with /status): source statuses for the "Updated HH:mm" notes. */
export const STATUS_REFRESH_MS = 30_000;
export const useHealth = () =>
  useQuery({ queryKey: ['health'], queryFn: () => pub<Health>('/health'), refetchInterval: STATUS_REFRESH_MS, staleTime: 0 });
