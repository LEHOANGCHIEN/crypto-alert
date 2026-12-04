import { useTranslation } from 'react-i18next';
import { useResendVerification } from '../../shared/auth/useResendVerification';
import { Button } from '../../shared/ui/Button';

/** Why posting does not work yet, and the way out: the verification email again. */
export function VerifyNotice() {
  const { t } = useTranslation();
  const { resend, busy } = useResendVerification();
  return (
    <div role="alert" data-testid="verify-notice" className="flex flex-wrap items-center justify-between gap-3 rounded-site-card border border-warning bg-surface px-4 py-3 text-body text-text">
      <span className="min-w-0 flex-1 basis-60">{t('errors.EMAIL_NOT_VERIFIED')}</span>
      <Button variant="secondary" disabled={busy} data-testid="verify-notice-resend" onClick={() => void resend()}>
        {t('community.verify.resend')}
      </Button>
    </div>
  );
}
