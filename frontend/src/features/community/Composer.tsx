import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../shared/api/http';
import { useAuth } from '../../shared/auth/auth.store';
import { errorText, issueText } from '../../shared/i18n/errorText';
import { Button } from '../../shared/ui/Button';
import { TextAreaField } from '../../shared/ui/TextAreaField';
import { toast } from '../../shared/ui/toast';
import { validateText, type Issue } from '../../shared/validation/rules';
import { VerifyNotice } from './VerifyNotice';

type Props = {
  /** Unique on the page: id of the field and part of the test ids. */
  name: string;
  label: string;
  placeholder?: string;
  max: number;
  submitLabel: string;
  initial?: string;
  rows?: number;
  autoFocus?: boolean;
  /** Sends the text; the field is emptied when it resolves. `false` = not sent, the caller shows why. */
  onSubmit: (body: string) => Promise<unknown>;
  onCancel?: () => void;
  /** Controls next to the submit button (coin of a mind). */
  children?: ReactNode;
};

/** One text field with a counter: minds, comments, replies and their edits. Only a new text needs a verified email. */
export function Composer({ name, label, placeholder, max, submitLabel, initial = '', rows = 3, autoFocus, onSubmit, onCancel, children }: Props) {
  const { t } = useTranslation();
  const verified = useAuth((s) => s.user?.emailVerified ?? false);
  const [body, setBody] = useState(initial);
  const [issue, setIssue] = useState<Issue | undefined>();
  const [refused, setRefused] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const problem = validateText(body, 1, max);
    setIssue(problem);
    if (problem) return;
    setBusy(true);
    try {
      if ((await onSubmit(body)) !== false) setBody('');
    } catch (err) {
      const field = err instanceof ApiError ? err.details?.find((d) => d.field === 'body') : undefined;
      if (field) setIssue(field);
      else if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') setRefused(true);
      else toast.error(errorText(t, err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form noValidate onSubmit={(e) => void submit(e)} data-testid={`composer-${name}`} className="flex flex-col gap-2">
      {(refused || (!initial && !verified)) && <VerifyNotice />}
      <TextAreaField
        name={name}
        label={label}
        hideLabel
        placeholder={placeholder ?? label}
        rows={rows}
        max={max}
        autoFocus={autoFocus}
        value={body}
        error={issueText(t, issue)}
        onChange={(e) => {
          setBody(e.target.value);
          setIssue(undefined);
        }}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>{children}</div>
        <div className="flex gap-2">
          {onCancel && (
            <Button variant="secondary" data-testid={`cancel-${name}`} onClick={onCancel}>
              {t('community.cancel')}
            </Button>
          )}
          <Button type="submit" data-testid={`submit-${name}`} disabled={busy} aria-busy={busy}>
            {submitLabel}
          </Button>
        </div>
      </div>
    </form>
  );
}
