import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { AssistantMessage } from '../../shared/api/types';
import { AlertDraftCard } from './AlertDraftCard';
import { AnswerText } from './AnswerText';
import { MetaLine } from './MetaLine';
import { ScreenCard } from './ScreenCard';
import { Suggestions } from './Suggestions';
import { ToolChips } from './ToolChips';
import { assistantErrorText } from './lib/errors';
import { draftKey, useDock } from './dock.store';
import { useAssistantStatus, useSendMessage } from './queries';

export const MESSAGE_MAX = 1000;
const COUNTER_FROM = 900;

type Props = {
  conversationId: number | null;
  messages: AssistantMessage[];
  /** The pair the user is looking at (symbol and chart pages): shown as a chip and sent as `context.symbol`. */
  symbol: string | null;
  onConversation: (id: number) => void;
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
};

/** Messages + composer, shared by the dock and `/assistant`. Only "Gửi" (or Enter) calls the AI. */
export function AssistantChat({ conversationId, messages, symbol, onConversation, inputRef }: Props) {
  const { t, i18n } = useTranslation();
  const status = useAssistantStatus();
  const send = useSendMessage();
  // The composer text lives in the dock store per conversation, so closing the dock (backdrop, Esc, ✕) never loses it.
  const text = useDock((s) => s.drafts[draftKey(conversationId)] ?? '');
  const setDraft = useDock((s) => s.setDraft);
  const setText = (value: string) => setDraft(conversationId, value);
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ text: string; error: unknown } | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const off = status.data?.enabled === false;
  const used = status.data?.remainingToday === 0;
  const blocked = off || used || pending !== null;

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [messages.length, pending, failed]);

  const submit = (value: string) => {
    const trimmed = value.trim();
    if (trimmed === '' || blocked) return;
    setPending(trimmed);
    setFailed(null);
    setText('');
    send.mutate(
      { conversationId, text: trimmed, locale: i18n.language === 'en' ? 'en' : 'vi', symbol },
      {
        onSuccess: (res) => onConversation(res.conversation.id),
        onError: (error) => {
          setText(trimmed); // the typed text goes back into the box
          setFailed({ text: trimmed, error });
        },
        onSettled: () => setPending(null),
      },
    );
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit(text);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit(text);
    }
  };

  return (
    <div data-testid="assistant-chat" className="flex min-h-0 flex-1 flex-col">
      <div data-testid="assistant-messages" aria-live="polite" className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        {messages.length === 0 && pending === null && <p className="text-body text-text-muted">{t('assistant.empty')}</p>}
        {messages.map((m) =>
          m.role === 'user' ? (
            <UserBubble key={m.id} text={m.text} />
          ) : (
            <article key={m.id} data-testid="assistant-message" data-message-id={m.id} aria-label={t('assistant.answer')} className="flex flex-col gap-3">
              <ToolChips calls={m.toolCalls} />
              <AnswerText text={m.text} citations={m.citations} />
              {m.action?.type === 'alert' && conversationId !== null && <AlertDraftCard messageId={m.id} conversationId={conversationId} action={m.action} />}
              {m.action?.type === 'screen' && <ScreenCard action={m.action} dataAt={m.dataAt} />}
              <MetaLine message={m} />
            </article>
          ),
        )}
        {pending !== null && (
          <>
            <UserBubble text={pending} pending />
            <p data-testid="assistant-waiting" role="status" className="text-meta text-text-muted">
              {t('assistant.waiting')}
            </p>
          </>
        )}
        {failed && (
          <div data-testid="assistant-error" role="alert" className="flex flex-wrap items-center gap-2 text-meta text-danger">
            <span>{assistantErrorText(t, failed.error)}</span>
            {!off && !used && (
              <button type="button" data-testid="assistant-retry" onClick={() => submit(failed.text)} className="rounded-button border border-border px-2 py-0.5 text-text hover:bg-surface-2">
                {t('assistant.retry')}
              </button>
            )}
          </div>
        )}
        <div ref={endRef} />
      </div>
      <div className="flex flex-col gap-2 border-t border-border p-3">
        {messages.length === 0 && pending === null && !off && <Suggestions onPick={(v) => (setText(v), inputRef?.current?.focus())} />}
        {off && (
          <p data-testid="assistant-off" role="status" className="text-meta text-warning">
            {t('assistant.off')}
          </p>
        )}
        {symbol && (
          <span data-testid="assistant-context" className="self-start rounded-chip bg-surface-2 px-2 py-0.5 text-meta text-text-muted">
            {t('assistant.viewing', { symbol })}
          </span>
        )}
        <form onSubmit={onSubmit} className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            data-testid="assistant-input"
            value={text}
            rows={2}
            maxLength={MESSAGE_MAX}
            disabled={off || used}
            readOnly={pending !== null}
            aria-label={t('assistant.inputLabel')}
            placeholder={t('assistant.placeholder')}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            className="min-h-0 flex-1 resize-none rounded-input border border-border bg-surface-2 px-3 py-2 text-body text-text placeholder:text-text-faint disabled:opacity-60"
          />
          <button
            type="submit"
            data-testid="assistant-send"
            aria-label={t('assistant.send')}
            title={t('assistant.send')}
            disabled={blocked || text.trim() === ''}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-button bg-accent text-bg disabled:cursor-not-allowed disabled:bg-surface-3 disabled:text-text-faint"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </button>
        </form>
        <div className="flex justify-between gap-2 text-meta text-text-faint">
          <span data-testid="assistant-remaining">{status.data && !off ? t('assistant.remaining', { count: status.data.remainingToday }) : ''}</span>
          {text.length >= COUNTER_FROM && (
            <span data-testid="assistant-counter" className={text.length >= MESSAGE_MAX ? 'text-danger' : ''}>
              {t('assistant.counter', { count: text.length, max: MESSAGE_MAX })}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function UserBubble({ text, pending = false }: { text: string; pending?: boolean }) {
  const { t } = useTranslation();
  return (
    <div data-testid="assistant-user-message" data-pending={pending || undefined} aria-label={t('assistant.you')} className={`ml-8 self-end whitespace-pre-wrap break-words rounded-card bg-surface-2 px-3 py-2 text-body text-text ${pending ? 'opacity-70' : ''}`}>
      {text}
    </div>
  );
}
