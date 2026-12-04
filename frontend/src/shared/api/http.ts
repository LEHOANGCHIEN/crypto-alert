import type { ApiErrorEnvelope, ApiSuccess, FieldError, RefreshResult } from './types';

const BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';
/** For full-page navigations that must reach the backend (the Google sign-in redirect flow); everything else goes through `request`. */
export const API_BASE: string = BASE;

/** `code` is an API.md error code, or NETWORK_ERROR (client-only, translated as unknown). */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly details?: FieldError[],
    readonly status = 0,
  ) {
    super(code);
  }
}

let accessToken: string | null = null;
let authFailureHandler: (() => void) | null = null;
let refreshing: Promise<RefreshResult | null> | null = null;
const tokenListeners = new Set<(token: string | null) => void>();

/** The access token lives in memory only (ADR-11). Listeners (the socket client) hear every change. */
export const setAccessToken = (t: string | null): void => {
  if (t === accessToken) return;
  accessToken = t;
  for (const fn of tokenListeners) fn(t);
};
/** Subscribe to access-token changes (login, logout, refresh). Returns the unsubscribe function. */
export const onAccessTokenChange = (fn: (token: string | null) => void): (() => void) => {
  tokenListeners.add(fn);
  return () => tokenListeners.delete(fn);
};
export const getAccessToken = (): string | null => accessToken;
/** Called when the session cannot be refreshed any more (user must log in again). */
export const setAuthFailureHandler = (fn: (() => void) | null): void => {
  authFailureHandler = fn;
};

/** `FormData` goes out as multipart (the browser writes the header with the boundary), everything else as JSON. */
async function call(method: string, path: string, body: unknown, withAuth: boolean): Promise<Response> {
  const headers: Record<string, string> = {};
  const form = body instanceof FormData;
  if (body !== undefined && !form) headers['Content-Type'] = 'application/json';
  if (withAuth && accessToken) headers.Authorization = `Bearer ${accessToken}`;
  try {
    return await fetch(`${BASE}${path}`, { method, headers, body: form ? body : body === undefined ? undefined : JSON.stringify(body), credentials: 'same-origin' });
  } catch {
    throw new ApiError('NETWORK_ERROR');
  }
}

async function send(method: string, path: string, body: unknown, withAuth: boolean): Promise<unknown> {
  return unwrap(await call(method, path, body, withAuth));
}

async function unwrap(res: Response): Promise<unknown> {
  let json: ApiSuccess<unknown> | ApiErrorEnvelope | null = null;
  try {
    json = (await res.json()) as ApiSuccess<unknown> | ApiErrorEnvelope;
  } catch {
    /* not JSON */
  }
  if (!json) throw new ApiError('INTERNAL_ERROR', undefined, res.status);
  if (json.success) return json.data;
  throw new ApiError(json.error.code, json.error.details, res.status);
}

/** Single-flight: concurrent callers share one POST /auth/refresh. null = session is gone. */
export function refreshSession(): Promise<RefreshResult | null> {
  refreshing ??= send('POST', '/auth/refresh', undefined, false)
    .then((d) => {
      const r = d as RefreshResult;
      setAccessToken(r.accessToken);
      return r;
    })
    .catch((e: unknown) => {
      if (e instanceof ApiError && e.code === 'REFRESH_TOKEN_INVALID') {
        setAccessToken(null);
        return null;
      }
      throw e; // network trouble is not a logout
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

const isAuthExpiry = (e: unknown): boolean => e instanceof ApiError && (e.code === 'TOKEN_EXPIRED' || e.code === 'UNAUTHENTICATED');

/** Refreshes the session once when the access token expired, then tries again. */
async function withRefresh<T>(attempt: () => Promise<T>): Promise<T> {
  try {
    return await attempt();
  } catch (e) {
    if (!isAuthExpiry(e)) throw e;
    const refreshed = await refreshSession();
    if (!refreshed) {
      authFailureHandler?.();
      throw e;
    }
    return attempt();
  }
}

/** Every call to the backend goes through this file. Unwraps the envelope; refreshes once on token expiry. */
export async function request<T>(method: string, path: string, body?: unknown, opts: { auth?: boolean } = {}): Promise<T> {
  const withAuth = opts.auth !== false;
  const attempt = async () => (await send(method, path, body, withAuth)) as T;
  return withAuth ? withRefresh(attempt) : attempt();
}

/** A file that only the logged-in user may see (an `<img src>` cannot send the access token). */
export const requestBlob = (path: string): Promise<Blob> =>
  withRefresh(async () => {
    const res = await call('GET', path, undefined, true);
    if (!res.ok) await unwrap(res); // throws the ApiError of the envelope
    return res.blob();
  });
