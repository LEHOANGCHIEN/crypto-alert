import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../shared/api/http';
import { Button } from '../../shared/ui/Button';
import { FormField } from '../../shared/ui/FormField';
import { PasswordInput } from '../../shared/ui/PasswordInput';
import { useForm } from '../../shared/ui/useForm';
import { validateEmail, validateRequired, type Issue } from '../../shared/validation/rules';
import { useAuth } from '../../shared/auth/auth.store';
import { useProviders } from '../../shared/auth/useProviders';
import { useDemoAccount } from '../../shared/auth/useDemoAccount';
import { issueText, errorText } from '../../shared/i18n/errorText';
import { AuthShell } from './AuthShell';
import { GoogleButton } from './GoogleButton';

/** `/login?error=<CODE>` comes from the Google redirect flow (API.md §3.1.1); any other value is ignored. */
const REDIRECT_ERRORS = ['GOOGLE_AUTH_FAILED', 'GOOGLE_EMAIL_UNVERIFIED', 'GOOGLE_NOT_CONFIGURED', 'RATE_LIMITED', 'DEMO_READ_ONLY'];

type Values = { email: string; password: string };
const validate = (v: Values): Partial<Record<keyof Values, Issue>> => {
  const out: Partial<Record<keyof Values, Issue>> = {};
  const e = validateEmail(v.email);
  if (e) out.email = e;
  const p = validateRequired(v.password);
  if (p) out.password = p;
  return out;
};

export function LoginPage() {
  const { t } = useTranslation();
  const login = useAuth((s) => s.login);
  const form = useForm<Values>({ email: '', password: '' }, validate);
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [formError, setFormError] = useState<{ err: unknown } | null>(() => {
    const code = params.get('error');
    return code && REDIRECT_ERRORS.includes(code) ? { err: new ApiError(code) } : null;
  });
  const [busy, setBusy] = useState(false);
  const providers = useProviders();
  const demo = useDemoAccount();
  const loginDemo = useAuth((s) => s.loginDemo);

  const onDemo = async () => {
    setFormError(null);
    setBusy(true);
    try {
      await loginDemo();
    } catch (err) {
      setFormError({ err });
    } finally {
      setBusy(false);
    }
  };

  // The message is already in state: remove the parameter so a reload or a copied link does not show it again.
  useEffect(() => {
    if (!params.has('error')) return;
    const next = new URLSearchParams(params);
    next.delete('error');
    setParams(next, { replace: true });
  }, [params, setParams]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!form.beginSubmit()) return;
    setBusy(true);
    try {
      await login(form.values.email.trim(), form.values.password);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      if (!form.applyServerErrors(apiErr?.details)) setFormError({ err });
      form.setValue('password', ''); // AC-AUTH-05: password field cleared
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell testId="page-login" title={t('auth.login.title')} subtitle={t('auth.login.subtitle')}>
      <form data-testid="auth-form" noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        {formError && (
          <p role="alert" data-testid="form-error" className="rounded-input border border-danger p-3 text-body text-danger">
            {errorText(t, formError.err)}
          </p>
        )}
        <FormField size="lg" name="email" type="email" autoComplete="email" placeholder={t('auth.placeholders.email')} label={t('fields.email')} value={form.values.email} error={issueText(t, form.issueOf('email'))} onChange={(e) => form.setValue('email', e.target.value)} onBlur={() => form.blur('email')} />
        <PasswordInput size="lg" name="password" autoComplete="current-password" label={t('fields.password')} value={form.values.password} error={issueText(t, form.issueOf('password'))} onChange={(e) => form.setValue('password', e.target.value)} onBlur={() => form.blur('password')} />
        {providers.data?.email && (
          <div className="-mt-2 text-right">
            <Link to="/forgot-password" data-testid="forgot-password-link" className="text-meta text-accent underline">
              {t('auth.login.forgot')}
            </Link>
          </div>
        )}
        <Button size="lg" type="submit" disabled={busy} data-testid="submit-login">
          {t('auth.login.submit')}
        </Button>
      </form>
      <GoogleButton from={(location.state as { from?: string } | null)?.from} />
      {demo.data?.enabled && (
        <Button size="lg" type="button" variant="secondary" disabled={busy} onClick={() => void onDemo()} data-testid="demo-login" className="mt-3 w-full">
          {t('auth.login.demo')}
        </Button>
      )}
      <p className="mt-6 text-body text-text-muted">
        {t('auth.login.noAccount')}{' '}
        <Link to="/register" className="text-accent underline">
          {t('auth.login.toRegister')}
        </Link>
      </p>
    </AuthShell>
  );
}
