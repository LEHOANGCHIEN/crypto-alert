import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ApiError, request } from '../../shared/api/http';
import { useAuth } from '../../shared/auth/auth.store';
import { errorText, issueText } from '../../shared/i18n/errorText';
import { Button } from '../../shared/ui/Button';
import { FormField } from '../../shared/ui/FormField';
import { toast } from '../../shared/ui/toast';
import { useForm } from '../../shared/ui/useForm';
import { validateConfirm, validatePassword, type Issue } from '../../shared/validation/rules';
import { AuthShell } from './AuthShell';
import { TOKEN_RE, useFragmentToken } from './lib/fragment-token';

type Values = { newPassword: string; confirmPassword: string };
const validate = (v: Values): Partial<Record<keyof Values, Issue>> => {
  const out: Partial<Record<keyof Values, Issue>> = {};
  const n = validatePassword(v.newPassword);
  if (n) out.newPassword = n;
  const c = validateConfirm(v.newPassword, v.confirmPassword);
  if (c) out.confirmPassword = c;
  return out;
};

/** `/reset-password#token=…`: the token is read once from the fragment, removed from the URL, and sent in a JSON body. */
export function ResetPasswordPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const token = useFragmentToken();
  const form = useForm<Values>({ newPassword: '', confirmPassword: '' }, validate);
  const [invalidFor, setInvalidFor] = useState<string | null>(null); // the token the server refused
  const [formError, setFormError] = useState<{ err: unknown } | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!token || !form.beginSubmit()) return;
    setBusy(true);
    try {
      await request<null>('POST', '/auth/reset-password', { token, newPassword: form.values.newPassword }, { auth: false });
      // Every session of the account was ended by the reset; a browser that still thinks it is logged in becomes a guest.
      if (useAuth.getState().status === 'authenticated') await useAuth.getState().logout();
      toast.success(t('auth.reset.success'));
      navigate('/login', { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EMAIL_TOKEN_INVALID') setInvalidFor(token);
      else if (!form.applyServerErrors(err instanceof ApiError ? err.details : undefined)) setFormError({ err });
    } finally {
      setBusy(false);
    }
  };

  const bad = token !== undefined && (token === null || invalidFor === token || !TOKEN_RE.test(token));
  return (
    <AuthShell testId="page-reset" title={t('auth.reset.title')} subtitle={t('auth.reset.subtitle')}>
      {token === undefined ? null : bad ? (
        <div className="flex flex-col gap-4">
          <p role="alert" data-testid="reset-invalid" className="rounded-input border border-danger p-3 text-body text-danger">
            {t('errors.EMAIL_TOKEN_INVALID')}
          </p>
          <Link to="/forgot-password" data-testid="reset-resend-link" className="text-accent underline">
            {t('auth.reset.resendLink')}
          </Link>
        </div>
      ) : (
        <form data-testid="reset-form" noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
          {formError && (
            <p role="alert" data-testid="form-error" className="rounded-input border border-danger p-3 text-body text-danger">
              {errorText(t, formError.err)}
            </p>
          )}
          <FormField size="lg" name="newPassword" type="password" autoComplete="new-password" placeholder={t('auth.placeholders.password')} label={t('fields.newPassword')} value={form.values.newPassword} error={issueText(t, form.issueOf('newPassword'))} onChange={(e) => form.setValue('newPassword', e.target.value)} onBlur={() => form.blur('newPassword')} />
          <FormField size="lg" name="confirmPassword" type="password" autoComplete="new-password" placeholder={t('auth.placeholders.confirmPassword')} label={t('fields.confirmPassword')} value={form.values.confirmPassword} error={issueText(t, form.issueOf('confirmPassword'))} onChange={(e) => form.setValue('confirmPassword', e.target.value)} onBlur={() => form.blur('confirmPassword')} />
          <Button size="lg" type="submit" disabled={busy} data-testid="reset-submit">
            {t('auth.reset.submit')}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
