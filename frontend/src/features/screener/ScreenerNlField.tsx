import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { ScreenerQuery } from '../../shared/api/types';
import { useAuth } from '../../shared/auth/auth.store';
import { errorText } from '../../shared/i18n/errorText';
import { Button } from '../../shared/ui/Button';
import { LoginHint } from '../community/LoginHint';
import { useParseScreener } from './queries';

export const NL_TEXT_MIN = 3;
export const NL_TEXT_MAX = 300;

/**
 * "Describe the filter in words" (AC-ASST-05, reviews/phase-7f-assistant.decision.md §6): the text goes to the server only on "Lọc";
 * the answer is applied exactly as the chips would apply it. Guests see the field disabled with a login link.
 */
export function ScreenerNlField({ onApply }: { onApply: (q: ScreenerQuery) => void }) {
  const { t, i18n } = useTranslation();
  // While the session is being restored the field is the signed-in one, disabled; guests see the login hint (never during `loading`).
  const status = useAuth((s) => s.status);
  const loggedIn = status === 'authenticated';
  const guest = status === 'guest';
  const parse = useParseScreener();
  const [text, setText] = useState('');
  const [unmatched, setUnmatched] = useState<string[]>([]);
  const trimmed = text.trim();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (trimmed.length < NL_TEXT_MIN || parse.isPending) return;
    parse.mutate(
      { text: trimmed, locale: i18n.language === 'en' ? 'en' : 'vi' },
      {
        onSuccess: (q) => {
          setUnmatched(q.unmatched);
          onApply(q);
        },
      },
    );
  };

  return (
    <form data-testid="screener-nl" onSubmit={submit} className="flex flex-col gap-1">
      <div className="flex gap-2">
        <input
          type="text"
          data-testid="screener-nl-input"
          value={text}
          maxLength={NL_TEXT_MAX}
          disabled={!loggedIn}
          placeholder={t('screener.nl.placeholder')}
          aria-label={t('screener.nl.label')}
          aria-describedby={parse.isError ? 'screener-nl-error' : undefined}
          onChange={(e) => setText(e.target.value)}
          className="h-9 min-w-0 flex-1 rounded-input border border-border bg-surface-2 px-3 text-body text-text placeholder:text-text-faint disabled:opacity-60"
        />
        <Button type="submit" variant="secondary" data-testid="screener-nl-submit" disabled={!loggedIn || parse.isPending || trimmed.length < NL_TEXT_MIN} className="h-9">
          {parse.isPending ? t('screener.nl.working') : t('screener.nl.submit')}
        </Button>
      </div>
      {guest && <LoginHint text={t('screener.nl.login')} testId="screener-nl-login" />}
      {parse.isError && (
        <p id="screener-nl-error" data-testid="screener-nl-error" role="alert" className="text-meta text-danger">
          {errorText(t, parse.error)}
        </p>
      )}
      {!parse.isError && unmatched.length > 0 && (
        <p data-testid="screener-nl-unmatched" className="text-meta text-text-muted">
          {t('screener.nl.unmatched', { items: unmatched.join('; ') })}
        </p>
      )}
    </form>
  );
}
