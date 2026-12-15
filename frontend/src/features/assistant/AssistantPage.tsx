import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../shared/api/http';
import { useFormat } from '../../shared/format/useFormat';
import { useNow } from '../../shared/format/useNow';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { toast } from '../../shared/ui/toast';
import { AssistantChat } from './AssistantChat';
import { useDock } from './dock.store';
import { assistantErrorText } from './lib/errors';
import { useConversation, useConversations, useDeleteConversation } from './queries';
import type { ConversationCard } from '../../shared/api/types';

const parseId = (v: string | null): number | null => (v !== null && /^[1-9]\d{0,9}$/.test(v) ? Number(v) : null);

/** `/assistant` (AC-ASST-01): the user's conversations, newest first, and the open one (`?c=<id>`). Below 768 px the list is a drawer. */
export function AssistantPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const raw = params.get('c');
  const id = parseId(raw);
  const list = useConversations();
  const conversation = useConversation(id);
  const remove = useDeleteConversation();
  const setDockConversation = useDock((s) => s.setConversation);
  const [asking, setAsking] = useState<ConversationCard | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const cards = list.data?.pages.flatMap((p) => p.items) ?? [];
  const notFound = (raw !== null && id === null) || (conversation.error instanceof ApiError && conversation.error.code === 'CONVERSATION_NOT_FOUND');

  const open = (next: number | null) => {
    setParams(next === null ? {} : { c: String(next) });
    setListOpen(false);
  };
  // The dock continues the conversation last opened here.
  useEffect(() => {
    if (id !== null && conversation.data) setDockConversation(id);
  }, [id, conversation.data, setDockConversation]);

  const confirmDelete = () => {
    if (!asking) return;
    remove.mutate(asking.id, {
      onSuccess: () => {
        if (asking.id === id) open(null);
        setAsking(null);
      },
      onError: (err) => toast.error(assistantErrorText(t, err)),
    });
  };

  return (
    <div data-testid="assistant-page" className="mx-auto flex w-full max-w-site flex-col gap-4">
      <div className="flex items-center gap-3">
        <h1 className="whitespace-nowrap text-price font-semibold">{t('assistant.page.title')}</h1>
        <div className="flex-1" />
        <button type="button" data-testid="assistant-list-toggle" aria-expanded={listOpen} onClick={() => setListOpen((o) => !o)} className="h-8 whitespace-nowrap rounded-button border border-border px-3 text-meta text-text hover:bg-surface-2 md:hidden">
          {t('assistant.page.showList')}
        </button>
        <button type="button" data-testid="assistant-page-new" onClick={() => open(null)} className="h-8 whitespace-nowrap rounded-button bg-accent px-3 text-meta font-medium text-bg">
          <span className="md:hidden">{`+ ${t('assistant.new')}`}</span>
          <span className="hidden md:inline">{`+ ${t('assistant.page.new')}`}</span>
        </button>
      </div>
      <div className="relative flex h-table gap-4">
        <nav
          aria-label={t('assistant.page.conversations')}
          data-testid="assistant-conversations"
          className={`${listOpen ? 'absolute inset-0 z-10 flex' : 'hidden'} flex-col gap-1 overflow-y-auto rounded-card border border-border bg-surface p-2 md:static md:flex md:w-side-column md:shrink-0`}
        >
          <h2 className="px-2 py-1 text-meta font-semibold uppercase tracking-wide text-text-faint">{t('assistant.page.conversations')}</h2>
          {list.isSuccess && cards.length === 0 && <p className="px-2 py-1 text-meta text-text-muted">{t('assistant.page.empty')}</p>}
          {cards.map((c) => (
            <ConversationRow key={c.id} card={c} active={c.id === id} onOpen={() => open(c.id)} onDelete={() => setAsking(c)} />
          ))}
          {list.hasNextPage && (
            <button type="button" onClick={() => void list.fetchNextPage()} disabled={list.isFetchingNextPage} className="rounded-input px-2 py-1 text-meta text-accent hover:bg-surface-2">
              {t('assistant.page.more')}
            </button>
          )}
        </nav>
        <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-card border border-border bg-surface">
          {notFound ? (
            <div data-testid="assistant-not-found" className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
              <p className="text-body text-text">{t('assistant.page.notFound')}</p>
              <Link to="/assistant" className="text-meta text-accent hover:underline">
                {t('assistant.page.new')}
              </Link>
            </div>
          ) : (
            <AssistantChat key={id ?? 'new'} conversationId={id} messages={conversation.data?.messages ?? []} symbol={null} onConversation={(c) => c !== id && open(c)} inputRef={inputRef} />
          )}
        </section>
      </div>
      {asking && (
        <ConfirmDialog
          text={t('assistant.page.deleteConfirm', { title: asking.title })}
          confirmLabel={t('assistant.page.deleteOk')}
          cancelLabel={t('assistant.page.cancel')}
          busy={remove.isPending}
          onConfirm={confirmDelete}
          onCancel={() => setAsking(null)}
        />
      )}
    </div>
  );
}

function ConversationRow({ card, active, onOpen, onDelete }: { card: ConversationCard; active: boolean; onOpen: () => void; onDelete: () => void }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const now = useNow();
  return (
    <div data-testid="assistant-conversation" data-id={card.id} className={`group flex items-center gap-1 rounded-input ${active ? 'bg-surface-3' : 'hover:bg-surface-2'}`}>
      <button type="button" aria-current={active ? 'page' : undefined} onClick={onOpen} className="flex min-w-0 flex-1 flex-col px-2 py-2 text-left">
        <span className="truncate text-body text-text">{card.title}</span>
        <span className="text-meta text-text-faint">{fmt.relativeTime(Date.parse(card.updatedAt), now)}</span>
      </button>
      <button type="button" data-testid="assistant-conversation-delete" aria-label={t('assistant.page.delete')} title={t('assistant.page.delete')} onClick={onDelete} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-button text-text-faint hover:bg-surface-3 hover:text-text">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
        </svg>
      </button>
    </div>
  );
}
