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

type DockState = Saved & { setOpen: (open: boolean) => void; toggle: () => void; setConversation: (id: number | null) => void };

/** The assistant dock: open or closed and the current conversation, kept for this browser tab (sessionStorage). */
export const useDock = create<DockState>((set, get) => {
  const persist = (next: Partial<Saved>) => {
    set(next);
    save({ open: get().open, conversationId: get().conversationId });
  };
  return {
    ...load(),
    setOpen: (open) => persist({ open }),
    toggle: () => persist({ open: !get().open }),
    setConversation: (conversationId) => persist({ conversationId }),
  };
});
