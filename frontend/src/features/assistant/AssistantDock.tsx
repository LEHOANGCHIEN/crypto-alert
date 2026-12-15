import { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../shared/api/http';
import { useAuth } from '../../shared/auth/auth.store';
import { useFocusTrap } from '../../shared/ui/useFocusTrap';
import { AssistantChat } from './AssistantChat';
import { Sparkle } from './AssistantButton';
import { useDock } from './dock.store';
import { viewingSymbol } from './lib/viewing';
import { useConversation } from './queries';

/**
 * The assistant panel (mockup 12), mounted once in RootLayout: a 440 px panel on the right, a full-screen sheet below 768 px.
 * Opening it reads only our own API (status, the open conversation): no AI call until the user sends.
 */
export function AssistantDock() {
  const { t } = useTranslation();
  const authed = useAuth((s) => s.status === 'authenticated');
  const { open, conversationId, setOpen, setConversation } = useDock();
  const { pathname } = useLocation();
  const onPage = pathname === '/assistant' || pathname.startsWith('/assistant/');
  const visible = open && authed && !onPage;
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const conversation = useConversation(visible ? conversationId : null);
  useFocusTrap(panelRef, visible);

  useEffect(() => {
    if (!visible) return;
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [visible, setOpen]);

  // A conversation deleted elsewhere: start a new one instead of showing an error in the dock.
  const gone = conversation.error instanceof ApiError && conversation.error.code === 'CONVERSATION_NOT_FOUND';
  useEffect(() => {
    if (gone) setConversation(null);
  }, [gone, setConversation]);

  if (!visible) return null;
  const messages = conversationId !== null ? (conversation.data?.messages ?? []) : [];
  return (
    <>
      <div aria-hidden="true" className="fixed inset-0 z-40 hidden bg-bg/60 md:block" onClick={() => setOpen(false)} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="assistant-dock-title"
        data-testid="assistant-dock"
        className="fixed inset-0 z-40 flex flex-col bg-bg text-text md:left-auto md:w-dock md:border-l md:border-border"
      >
        <header className="flex h-header shrink-0 items-center gap-2 border-b border-border px-4">
          <Sparkle className="h-4 w-4 text-accent" />
          <h2 id="assistant-dock-title" className="text-section font-semibold text-accent">
            {t('assistant.title')}
          </h2>
          <span className="rounded-chip border border-border px-1.5 text-meta text-text-muted">{t('assistant.provider')}</span>
          <div className="flex-1" />
          <button type="button" data-testid="assistant-new" onClick={() => setConversation(null)} className="h-8 rounded-button border border-border px-2 text-meta text-text hover:bg-surface-2">
            {`+ ${t('assistant.new')}`}
          </button>
          <Link
            to={conversationId === null ? '/assistant' : `/assistant?c=${conversationId}`}
            data-testid="assistant-expand"
            onClick={() => setOpen(false)}
            className="flex h-8 items-center rounded-button border border-border px-2 text-meta text-text hover:bg-surface-2"
          >
            {t('assistant.expand')}
          </Link>
          <button type="button" data-testid="assistant-close" aria-label={t('assistant.close')} title={t('assistant.close')} onClick={() => setOpen(false)} className="flex h-8 w-8 items-center justify-center rounded-button text-text-muted hover:bg-surface-2">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>
        <AssistantChat key={conversationId ?? 'new'} conversationId={conversationId} messages={messages} symbol={viewingSymbol(pathname)} onConversation={setConversation} inputRef={inputRef} />
      </div>
    </>
  );
}
