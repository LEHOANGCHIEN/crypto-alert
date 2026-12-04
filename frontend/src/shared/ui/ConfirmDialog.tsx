import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './Button';

/** Asks before something that cannot be undone. Esc and a click outside cancel; the focus starts on "Cancel" and returns afterwards. */
export function ConfirmDialog({ text, confirmLabel, cancelLabel, busy, onConfirm, onCancel }: { text: string; confirmLabel: string; cancelLabel: string; busy: boolean; onConfirm: () => void; onCancel: () => void }) {
  const textId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const cancel = useRef(onCancel);
  useEffect(() => {
    cancel.current = onCancel;
  }, [onCancel]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    boxRef.current?.querySelector('button')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && cancel.current();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      before?.focus();
    };
  }, []);
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-bg/70 p-4" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div ref={boxRef} role="alertdialog" aria-modal="true" aria-labelledby={textId} data-testid="confirm-dialog" className="flex w-full max-w-md flex-col gap-5 popover-dialog p-6">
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
      </div>
    </div>,
    document.body,
  );
}
