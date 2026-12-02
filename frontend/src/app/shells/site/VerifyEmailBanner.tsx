import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../shared/auth/auth.store';
import { useProviders } from '../../../shared/auth/useProviders';
import { useResendVerification } from '../../../shared/auth/useResendVerification';
import { Button } from '../../../shared/ui/Button';

export const BANNER_DISMISS_KEY = 'crypto-alert.verify-banner-dismissed';

/**
 * Soft email verification (Phase 7c3): shown to a logged-in user whose email is not verified, only while account email is on.
 * Part of the normal page flow (not fixed), one line; "dismiss" hides it for this browser session only. Nothing is locked.
 */
export function VerifyEmailBanner() {
  const { t } = useTranslation();
  const user = useAuth((s) => s.user);
  const providers = useProviders();
  const resend = useResendVerification();
  const [dismissed, setDismissed] = useState(() => sessionStorage.getItem(BANNER_DISMISS_KEY) === '1');
  if (!user || user.emailVerified || !providers.data?.email || dismissed) return null;
  return (
    <div data-testid="verify-email-banner" role="status" className="flex items-center gap-3 border-b border-border bg-surface-2 px-4 py-1 text-meta text-text">
      <span className="min-w-0 flex-1 truncate">{t('auth.verify.bannerText')}</span>
      <Button type="button" variant="secondary" onClick={() => void resend.resend()} disabled={resend.busy} data-testid="verify-email-banner-resend" className="shrink-0 whitespace-nowrap">
        {t('auth.verify.bannerResend')}
      </Button>
      <button
        type="button"
        aria-label={t('auth.verify.bannerDismiss')}
        data-testid="verify-email-banner-dismiss"
        className="h-8 w-8 shrink-0 rounded-button text-text-muted hover:text-text"
        onClick={() => {
          sessionStorage.setItem(BANNER_DISMISS_KEY, '1');
          setDismissed(true);
        }}
      >
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}
