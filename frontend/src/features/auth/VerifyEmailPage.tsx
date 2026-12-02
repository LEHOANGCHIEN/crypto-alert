import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ApiError, request } from '../../shared/api/http';
import { useAuth } from '../../shared/auth/auth.store';
import { useResendVerification } from '../../shared/auth/useResendVerification';
import { errorText } from '../../shared/i18n/errorText';
import { Button } from '../../shared/ui/Button';
import { AuthShell } from './AuthShell';
import { TOKEN_RE, useFragmentToken } from './lib/fragment-token';

type State = { kind: 'loading' } | { kind: 'ok' } | { kind: 'invalid'; err: unknown };
type Result = { token: string; state: State };

/** `/verify-email#token=…`: the token is read once, removed from the URL and POSTed exactly once (a second POST would burn it). */
export function VerifyEmailPage() {
  const { t } = useTranslation();
  const token = useFragmentToken();
  const loggedIn = useAuth((s) => s.status === 'authenticated');
  const resend = useResendVerification();
  const [result, setResult] = useState<Result | null>(null);
  const malformed = token !== undefined && (token === null || !TOKEN_RE.test(token));
  const state: State = malformed ? { kind: 'invalid', err: new ApiError('EMAIL_TOKEN_INVALID') } : result && result.token === token ? result.state : { kind: 'loading' };
  const started = useRef<string | null>(null); // the token already sent: a token is POSTed exactly once

  useEffect(() => {
    if (token === undefined || started.current === token) return;
    if (token === null || !TOKEN_RE.test(token)) return; // malformed: shown as invalid below, no request
    started.current = token;
    request<null>('POST', '/auth/verify-email', { token }, { auth: false }).then(
      async () => {
        setResult({ token, state: { kind: 'ok' } });
        await useAuth.getState().refreshMe().catch(() => undefined);
      },
      (err: unknown) => setResult({ token, state: { kind: 'invalid', err } }),
    );
  }, [token]);

  return (
    <AuthShell testId="page-verify" title={t('auth.verify.title')} subtitle="">
      {state.kind === 'loading' && (
        <p data-testid="verify-loading" className="text-body text-text-muted">
          {t('auth.verify.loading')}
        </p>
      )}
      {state.kind === 'ok' && (
        <div className="flex flex-col gap-4">
          <p role="status" data-testid="verify-success" className="rounded-input border border-accent p-3 text-body text-text">
            {t('auth.verify.success')}
          </p>
          <Link to={loggedIn ? '/account' : '/'} data-testid="verify-continue" className="text-accent underline">
            {loggedIn ? t('auth.verify.toAccount') : t('auth.verify.toHome')}
          </Link>
        </div>
      )}
      {state.kind === 'invalid' && (
        <div className="flex flex-col gap-4">
          <p role="alert" data-testid="verify-invalid" className="rounded-input border border-danger p-3 text-body text-danger">
            {errorText(t, state.err)}
          </p>
          {loggedIn && (
            <Button type="button" onClick={() => void resend.resend()} disabled={resend.busy} data-testid="verify-resend" className="self-start">
              {t('auth.verify.resend')}
            </Button>
          )}
        </div>
      )}
    </AuthShell>
  );
}
