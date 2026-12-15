import { useTranslation } from 'react-i18next';
import { useAuth } from '../../shared/auth/auth.store';
import { useLoginFirst } from '../community/useLoginFirst';
import { useDock } from './dock.store';

export function Sparkle({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="currentColor">
      <path d="M12 2l1.9 6.1L20 10l-6.1 1.9L12 18l-1.9-6.1L4 10l6.1-1.9L12 2zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" />
    </svg>
  );
}

/** "Trợ lý AI" in both headers: opens the dock; a guest goes to /login and comes back, a session still being restored waits for the result (AC-ASST-01). Text from 1280 px, icon below. */
export function AssistantButton({ display = 'flex' }: { display?: string }) {
  const { t } = useTranslation();
  const status = useAuth((s) => s.status);
  const open = useDock((s) => s.open);
  const toggle = useDock((s) => s.toggle);
  const loginFirst = useLoginFirst();
  // A signed-in user right after a reload (session still being restored) opens the dock; only a guest goes to /login.
  const onClick = () => loginFirst(toggle);
  return (
    <button
      type="button"
      data-testid="assistant-button"
      aria-label={t('assistant.open')}
      aria-expanded={status === 'authenticated' ? open : undefined}
      title={t('assistant.open')}
      onClick={onClick}
      className={`${display} h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-button bg-surface-2 text-text hover:bg-surface-3 xl:px-3`}
    >
      <Sparkle className="h-4 w-4 text-accent" />
      <span className="hidden whitespace-nowrap text-meta font-medium xl:inline">{t('assistant.open')}</span>
    </button>
  );
}
