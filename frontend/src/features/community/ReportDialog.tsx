import { useId, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ApiError, request } from '../../shared/api/http';
import type { ReportReason, TargetType } from '../../shared/api/types';
import { useAuth } from '../../shared/auth/auth.store';
import { errorText, issueText } from '../../shared/i18n/errorText';
import { Button } from '../../shared/ui/Button';
import { DialogFrame } from '../../shared/ui/DialogFrame';
import { TextAreaField } from '../../shared/ui/TextAreaField';
import { toast } from '../../shared/ui/toast';
import { validateText } from '../../shared/validation/rules';
import { refreshCommunity } from './queries';
import { VerifyNotice } from './VerifyNotice';

const REASONS: ReportReason[] = ['spam', 'scam', 'abuse', 'sexual', 'other'];
const NOTE_MAX = 300;

/** Reason and note of a report (AC-COMM-10). The third report hides the item, so everything on screen is asked again. */
export function ReportDialog({ type, id, onClose }: { type: TargetType; id: number; onClose: () => void }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const titleId = useId();
  const verified = useAuth((s) => s.user?.emailVerified ?? false);
  const [reason, setReason] = useState<ReportReason>('spam');
  const [note, setNote] = useState('');
  const [refused, setRefused] = useState(false);
  const [busy, setBusy] = useState(false);
  const issue = validateText(note, 0, NOTE_MAX);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (issue) return;
    setBusy(true);
    try {
      await request('POST', '/reports', { targetType: type, targetId: id, reason, ...(note.trim() && { note }) });
      toast.success(t('community.report.sent'));
      onClose();
      await refreshCommunity(client);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') setRefused(true);
      else toast.error(errorText(t, err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <DialogFrame labelledBy={titleId} testId="report-dialog" onClose={onClose}>
      <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <h2 id={titleId} className="text-page font-semibold text-text">
            {t('community.report.title')}
          </h2>
          <p className="text-body text-text-muted">{t('community.report.intro')}</p>
        </div>
        <fieldset className="flex flex-col gap-1">
          <legend className="sr-only">{t('community.report.reasonLabel')}</legend>
          {REASONS.map((r) => (
            <label key={r} className="flex cursor-pointer items-center gap-3 rounded-input px-2 py-1.5 text-body text-text hover:bg-surface-2">
              <input type="radio" name="report-reason" data-testid={`report-reason-${r}`} checked={reason === r} onChange={() => setReason(r)} className="h-4 w-4 accent-accent" />
              {t(`community.report.reasons.${r}`)}
            </label>
          ))}
        </fieldset>
        <TextAreaField name="report-note" label={t('community.report.note')} rows={3} max={NOTE_MAX} value={note} error={issueText(t, issue)} onChange={(e) => setNote(e.target.value)} />
        {(refused || !verified) && <VerifyNotice />}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" data-testid="report-cancel" onClick={onClose}>
            {t('community.cancel')}
          </Button>
          <Button type="submit" data-testid="report-submit" disabled={busy} aria-busy={busy}>
            {t('community.report.submit')}
          </Button>
        </div>
      </form>
    </DialogFrame>
  );
}
