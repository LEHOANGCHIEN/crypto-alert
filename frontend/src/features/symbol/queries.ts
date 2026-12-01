import { useQuery } from '@tanstack/react-query';
import { ApiError, request } from '../../shared/api/http';
import type { MarketCapPoint, MarketCapRange, PairTicker, Seasonals, SymbolDerivatives, SymbolOverview, SymbolProfile, Technicals, TechnicalsInterval } from '../../shared/api/types';

/** Overview, technicals and derivatives refetch every 60 s; live price and 24h change come from the tickers cache (ARCHITECTURE §3.6). */
export const SYMBOL_REFRESH_MS = 60_000;
const PAIRS_REFRESH_MS = 5_000;

/** A missing source (`SOURCE_UNAVAILABLE`) is an answer, not a transient failure: no retries. */
const noRetryOnSource = (failures: number, error: unknown): boolean => !(error instanceof ApiError && error.code === 'SOURCE_UNAVAILABLE') && failures < 1;
const pub = <T,>(path: string) => request<T>('GET', path, undefined, { auth: false });
const base = (symbol: string) => `/symbols/${encodeURIComponent(symbol)}`;

export const useSymbolOverview = (symbol: string, enabled = true) =>
  useQuery({ queryKey: ['symbol-page', symbol, 'overview'], queryFn: () => pub<SymbolOverview>(`${base(symbol)}/overview`), enabled, refetchInterval: SYMBOL_REFRESH_MS, retry: noRetryOnSource });

export const useSymbolProfile = (symbol: string, enabled = true) =>
  useQuery({ queryKey: ['symbol-page', symbol, 'profile'], queryFn: () => pub<SymbolProfile>(`${base(symbol)}/profile`), enabled, staleTime: 5 * 60_000, retry: noRetryOnSource });

export const useMarketCapHistory = (symbol: string, range: MarketCapRange, enabled: boolean) =>
  useQuery({ queryKey: ['symbol-page', symbol, 'market-cap-history', range], queryFn: () => pub<MarketCapPoint[]>(`${base(symbol)}/market-cap-history?range=${range}`), enabled, staleTime: 5 * 60_000, retry: noRetryOnSource });

export const useTechnicals = (symbol: string, interval: TechnicalsInterval, enabled = true) =>
  useQuery({ queryKey: ['symbol-page', symbol, 'technicals', interval], queryFn: () => pub<Technicals>(`${base(symbol)}/technicals?interval=${interval}`), enabled, refetchInterval: SYMBOL_REFRESH_MS, retry: noRetryOnSource });

export const useSeasonals = (symbol: string, enabled = true) =>
  useQuery({ queryKey: ['symbol-page', symbol, 'seasonals'], queryFn: () => pub<Seasonals>(`${base(symbol)}/seasonals`), enabled, staleTime: 5 * 60_000, retry: noRetryOnSource });

export const useSymbolDerivatives = (symbol: string, enabled = true) =>
  useQuery({ queryKey: ['symbol-page', symbol, 'derivatives'], queryFn: () => pub<SymbolDerivatives>(`${base(symbol)}/derivatives`), enabled, refetchInterval: SYMBOL_REFRESH_MS, retry: noRetryOnSource });

export const useSymbolPairs = (symbol: string, enabled = true) =>
  useQuery({ queryKey: ['symbol-page', symbol, 'pairs'], queryFn: () => pub<PairTicker[]>(`${base(symbol)}/pairs`), enabled, refetchInterval: PAIRS_REFRESH_MS, retry: noRetryOnSource });
