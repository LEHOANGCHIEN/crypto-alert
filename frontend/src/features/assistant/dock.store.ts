import { create } from 'zustand';

const KEY = 'assistant.dock';
type Saved = { open: boolean; conversationId: number | null };

function load(): Saved {
  try {
    const raw = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Partial<Saved> | null;
    return { open: raw?.open === true, conversationId: typeof raw?.conversationId === 'number' ? raw.conversationId : null };
  } catch {
    return { open: false, conversationId: null };
  }
}

function save(s: Saved): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode / storage full: the dock still works for this page */
  }
}

/** The key of a composer draft: the conversation id, or `new` for a conversation not started yet. */
export const draftKey = (conversationId: number | null): string => (conversationId === null ? 'new' : String(conversationId));

type DockState = Saved & {
  /** Unsent composer text per conversation (memory only): closing the dock keeps it, reopening restores it (owner, 2026-12-05). */
  drafts: Record<string, string>;
  setOpen: (open: boolean) => void;
  toggle: () => void;
  setConversation: (id: number | null) => void;
  setDraft: (conversationId: number | null, text: string) => void;
};

/** The assistant dock: open or closed and the current conversation, kept for this browser tab (sessionStorage). */
export const useDock = create<DockState>((set, get) => {
  const persist = (next: Partial<Saved>) => {
    set(next);
    save({ open: get().open, conversationId: get().conversationId });
  };
  return {
    ...load(),
    drafts: {},
    setOpen: (open) => persist({ open }),
    toggle: () => persist({ open: !get().open }),
    setConversation: (conversationId) => persist({ conversationId }),
    setDraft: (conversationId, text) =>
      set((s) => {
        const drafts = { ...s.drafts };
        if (text === '') delete drafts[draftKey(conversationId)];
        else drafts[draftKey(conversationId)] = text;
        return { drafts };
      }),
  };
});
