import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { request } from '../api/http';
import { errorText } from '../i18n/errorText';
import { toast } from '../ui/toast';

/** "Resend verification email" (banner, /account, /verify-email): one request, translated success / error toast. */
export function useResendVerification() {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const resend = async (): Promise<void> => {
    setBusy(true);
    try {
      await request<null>('POST', '/auth/resend-verification');
      toast.success(t('auth.verify.resent'));
    } catch (err) {
      toast.error(errorText(t, err));
    } finally {
      setBusy(false);
    }
  };
  return { resend, busy };
}
