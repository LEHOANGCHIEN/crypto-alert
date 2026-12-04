import { useId } from 'react';
import { Button } from './Button';
import { DialogFrame } from './DialogFrame';

/** Asks before something that cannot be undone. The focus starts on "Cancel". */
export function ConfirmDialog({ text, confirmLabel, cancelLabel, busy, onConfirm, onCancel }: { text: string; confirmLabel: string; cancelLabel: string; busy: boolean; onConfirm: () => void; onCancel: () => void }) {
  const textId = useId();
  return (
    <DialogFrame role="alertdialog" labelledBy={textId} testId="confirm-dialog" onClose={onCancel}>
      <p id={textId} className="text-body text-text">
        {text}
      </p>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" data-testid="confirm-cancel" onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button data-testid="confirm-ok" disabled={busy} aria-busy={busy} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </DialogFrame>
  );
}
