import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ApiError, request } from '../../shared/api/http';
import { useProviders } from '../../shared/auth/useProviders';
import { errorText, issueText } from '../../shared/i18n/errorText';
import { Button } from '../../shared/ui/Button';
import { FormField } from '../../shared/ui/FormField';
import { useForm } from '../../shared/ui/useForm';
import { validateEmail, type Issue } from '../../shared/validation/rules';
import { AuthShell } from './AuthShell';

export const FORGOT_COOLDOWN_MS = 60_000;

const validate = (v: { email: string }): Partial<Record<'email', Issue>> => {
  const e = validateEmail(v.email);
  return e ? { email: e } : {};
};

/** `/forgot-password` (guest only): the same generic message for every address; the form stays disabled for 60 s after a send. */
export function ForgotPasswordPage() {
  const { t } = useTranslation();
  const providers = useProviders();
  const form = useForm<{ email: string }>({ email: '' }, validate);
  const [sent, setSent] = useState(false);
  const [cooldown, setCooldown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<{ err: unknown } | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (cooldown || !form.beginSubmit()) return;
    setBusy(true);
    try {
      await request<null>('POST', '/auth/forgot-password', { email: form.values.email.trim() }, { auth: false });
      setSent(true);
      setCooldown(true);
      timer.current = setTimeout(() => setCooldown(false), FORGOT_COOLDOWN_MS);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EMAIL_UNAVAILABLE') setUnavailable(true);
      else if (!form.applyServerErrors(err instanceof ApiError ? err.details : undefined)) setFormError({ err });
    } finally {
      setBusy(false);
    }
  };

  const off = unavailable || (providers.data !== undefined && !providers.data.email);
  return (
    <AuthShell testId="page-forgot" title={t('auth.forgot.title')} subtitle={t('auth.forgot.subtitle')}>
      {providers.isPending && !unavailable ? null : off ? (
        <p role="alert" data-testid="forgot-unavailable" className="rounded-input border border-danger p-3 text-body text-danger">
          {t('errors.EMAIL_UNAVAILABLE')}
        </p>
      ) : (
        <form data-testid="forgot-form" noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
          {formError && (
            <p role="alert" data-testid="forgot-error" className="rounded-input border border-danger p-3 text-body text-danger">
              {errorText(t, formError.err)}
            </p>
          )}
          {sent && (
            <p role="status" data-testid="forgot-sent" className="rounded-input border border-accent p-3 text-body text-text">
              {t('auth.forgot.sent')}
            </p>
          )}
          <FormField size="lg" name="email" type="email" autoComplete="email" placeholder={t('auth.placeholders.email')} label={t('fields.email')} value={form.values.email} error={issueText(t, form.issueOf('email'))} onChange={(e) => form.setValue('email', e.target.value)} onBlur={() => form.blur('email')} disabled={cooldown} />
          <Button size="lg" type="submit" disabled={busy || cooldown} data-testid="forgot-submit">
            {t('auth.forgot.submit')}
          </Button>
        </form>
      )}
      <p className="mt-6 text-body text-text-muted">
        <Link to="/login" className="text-accent underline">
          {t('auth.forgot.toLogin')}
        </Link>
      </p>
    </AuthShell>
  );
}
