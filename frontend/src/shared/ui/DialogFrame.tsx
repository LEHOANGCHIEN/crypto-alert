import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

type Props = { role?: 'dialog' | 'alertdialog'; labelledBy: string; testId: string; onClose: () => void; children: ReactNode };

/** Modal box in the middle of the page. Esc and a click outside close it; the focus starts on its first control and returns afterwards. */
export function DialogFrame({ role = 'dialog', labelledBy, testId, onClose, children }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    boxRef.current?.querySelector<HTMLElement>('button, input, textarea')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      before?.focus();
    };
  }, []);
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-bg/70 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={boxRef} role={role} aria-modal="true" aria-labelledby={labelledBy} data-testid={testId} className="flex max-h-full w-full max-w-md flex-col gap-5 overflow-y-auto popover-dialog p-6">
        {children}
      </div>
    </div>,
    document.body,
  );
}
