import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '../../shared/api/http';
import { retryUnlessAnswered as retry } from '../../shared/api/queryClient';
import type { Alert, AssistantMessage, AssistantStatus, Conversation, ConversationCard, Page, SendResult } from '../../shared/api/types';
import { useAuth } from '../../shared/auth/auth.store';

/** Query keys (frontend/CONTEXT.md). None of these reads calls the AI: only `useSendMessage` does, on the user's click. */
export const ASSISTANT_KEYS = {
  status: ['assistant', 'status'] as const,
  conversations: ['assistant', 'conversations'] as const,
  conversation: (id: number) => ['assistant', 'conversation', id] as const,
};

const useAuthed = () => useAuth((s) => s.status === 'authenticated');

export function useAssistantStatus() {
  return useQuery({ queryKey: ASSISTANT_KEYS.status, queryFn: () => request<AssistantStatus>('GET', '/assistant/status'), enabled: useAuthed(), retry });
}

export function useConversations(enabled = true) {
  const authed = useAuthed();
  return useInfiniteQuery({
    queryKey: ASSISTANT_KEYS.conversations,
    queryFn: ({ pageParam }) => request<Page<ConversationCard>>('GET', `/assistant/conversations${pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : ''}`),
    initialPageParam: '',
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: authed && enabled,
    retry,
  });
}

export function useConversation(id: number | null) {
  return useQuery({
    queryKey: ASSISTANT_KEYS.conversation(id ?? 0),
    queryFn: () => request<Conversation>('GET', `/assistant/conversations/${id}`),
    enabled: useAuthed() && id !== null,
    retry,
  });
}

export type SendInput = { conversationId: number | null; text: string; locale: 'vi' | 'en'; symbol: string | null };

/** `POST /assistant/messages`: the answer is put into the conversation's cache; the list and the remaining count are reloaded. */
export function useSendMessage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ conversationId, text, locale, symbol }: SendInput) =>
      request<SendResult>('POST', '/assistant/messages', { ...(conversationId === null ? {} : { conversationId }), text, locale, ...(symbol === null ? {} : { context: { symbol } }) }),
    onSuccess: ({ conversation, userMessage, assistantMessage }) => {
      qc.setQueryData<Conversation>(ASSISTANT_KEYS.conversation(conversation.id), (old) => ({
        id: conversation.id,
        title: conversation.title,
        messages: [...(old?.messages ?? []), userMessage, assistantMessage],
      }));
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ASSISTANT_KEYS.status });
      void qc.invalidateQueries({ queryKey: ASSISTANT_KEYS.conversations });
    },
  });
}

export function useDeleteConversation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => request<{ id: number }>('DELETE', `/assistant/conversations/${id}`),
    onSuccess: (_r, id) => qc.removeQueries({ queryKey: ASSISTANT_KEYS.conversation(id) }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ASSISTANT_KEYS.conversations });
      void qc.invalidateQueries({ queryKey: ASSISTANT_KEYS.status });
    },
  });
}

/** Replaces one stored message in its conversation's cache (the card's new state). */
function useReplaceMessage() {
  const qc = useQueryClient();
  return (conversationId: number, message: AssistantMessage) =>
    qc.setQueryData<Conversation>(ASSISTANT_KEYS.conversation(conversationId), (old) => (old ? { ...old, messages: old.messages.map((m) => (m.id === message.id ? message : m)) } : old));
}

/** "Tạo" on an alert draft: the only way an assistant answer becomes an alert. */
export function useConfirmAlert(conversationId: number) {
  const qc = useQueryClient();
  const replace = useReplaceMessage();
  return useMutation({
    mutationFn: (messageId: number) => request<{ alert: Alert; message: AssistantMessage }>('POST', `/assistant/messages/${messageId}/confirm-alert`),
    onSuccess: ({ alert, message }) => {
      replace(conversationId, message);
      qc.setQueryData<Alert[]>(['alerts'], (old) => (old ? [alert, ...old.filter((a) => a.id !== alert.id)] : old));
      void qc.invalidateQueries({ queryKey: ['alerts'] });
    },
  });
}

export function useDismissAlert(conversationId: number) {
  const replace = useReplaceMessage();
  return useMutation({
    mutationFn: (messageId: number) => request<AssistantMessage>('POST', `/assistant/messages/${messageId}/dismiss`),
    onSuccess: (message) => replace(conversationId, message),
  });
}
