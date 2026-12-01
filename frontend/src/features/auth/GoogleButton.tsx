import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { siGoogle } from 'simple-icons';
import { API_BASE, request } from '../../shared/api/http';
import type { Providers } from '../../shared/api/types';

/** Only a relative path of our own site may be sent as returnTo; the backend validates it again. */
const safeReturnTo = (from: string | undefined): string => (from && from.startsWith('/') && !from.startsWith('//') && !from.startsWith('/\\') ? from : '/');

/**
 * "Continue with Google" (Phase 7c2). Shown only when `GET /auth/providers` says Google is on. A plain link: the browser
 * leaves for the backend (`/auth/google/start`), which redirects to Google and back; no token or code ever reaches this page.
 */
export function GoogleButton({ from }: { from?: string }) {
  const { t } = useTranslation();
  const providers = useQuery({ queryKey: ['auth', 'providers'], queryFn: () => request<Providers>('GET', '/auth/providers', undefined, { auth: false }), staleTime: 60_000 });
  if (!providers.data?.google) return null;
  return (
    <>
      <div className="my-5 flex items-center gap-3 text-meta text-text-muted" aria-hidden="true">
        <span className="h-px flex-1 bg-border" />
        {t('auth.google.or')}
        <span className="h-px flex-1 bg-border" />
      </div>
      <a
        href={`${API_BASE}/auth/google/start?returnTo=${encodeURIComponent(safeReturnTo(from))}`}
        data-testid="google-button"
        className="inline-flex h-button-lg w-full items-center justify-center gap-3 rounded-button border border-border bg-surface-2 px-4 text-section font-medium text-text hover:bg-surface"
      >
        <svg aria-hidden="true" data-icon="google" viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="currentColor">
          <path d={siGoogle.path} />
        </svg>
        {t('auth.google.continue')}
      </a>
    </>
  );
}
