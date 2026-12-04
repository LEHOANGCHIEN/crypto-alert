import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { request } from '../../shared/api/http';
import type { AlertTriggeredPayload, Notification, NotificationList } from '../../shared/api/types';
import { useAuth } from '../../shared/auth/auth.store';
import { useFormat } from '../../shared/format/useFormat';
import { errorText } from '../../shared/i18n/errorText';
import { useSymbols } from '../../shared/market/queries';
import { toast } from '../../shared/ui/toast';
import { withAllRead, withRead } from './lib/cache';
import { communityText } from './lib/community';

export const NOTIFICATIONS_KEY = ['notifications'] as const;
/** API maximum (API.md §3.6): the bell panel and the /notifications page (AC-NOTIF-06) share this list. */
export const NOTIFICATIONS_LIMIT = 100;
/**
 * A fetch that started before a change (mark read, socket event) would return the old state and, arriving later, overwrite
 * the newer cache. Drop such in-flight fetches once the list is loaded (an initial fetch is kept: there is nothing to protect).
 */
export const dropStaleFetch = (qc: QueryClient): Promise<void> => (qc.getQueryData(NOTIFICATIONS_KEY) === undefined ? Promise.resolve() : qc.cancelQueries({ queryKey: NOTIFICATIONS_KEY }));

export const fetchNotifications = () => request<NotificationList>('GET', `/notifications?limit=${NOTIFICATIONS_LIMIT}`);

export const useNotifications = () => {
  const authed = useAuth((s) => s.status === 'authenticated');
  return useQuery({ queryKey: NOTIFICATIONS_KEY, queryFn: fetchNotifications, enabled: authed });
};

export function useMarkRead() {
  const qc = useQueryClient();
  const { t } = useTranslation();
  return useMutation({
    mutationFn: (id: number) => request<Notification>('POST', `/notifications/${id}/read`),
    onMutate: () => dropStaleFetch(qc),
    onSuccess: (n) =>
      qc.setQueryData<NotificationList>(NOTIFICATIONS_KEY, (old) => {
        const wasUnread = old?.items.some((x) => x.id === n.id && x.readAt === null) ?? false;
        return withRead(old, [n.id], Math.max(0, (old?.unreadCount ?? 0) - (wasUnread ? 1 : 0)), n.readAt ?? undefined);
      }),
    onError: (err) => toast.error(errorText(t, err)),
  });
}

export function useMarkAllRead() {
  const qc = useQueryClient();
  const { t } = useTranslation();
  return useMutation({
    mutationFn: () => request<{ updated: number }>('POST', '/notifications/read-all'),
    onMutate: () => dropStaleFetch(qc),
    onSuccess: () => qc.setQueryData<NotificationList>(NOTIFICATIONS_KEY, (old) => withAllRead(old)),
    onError: (err) => toast.error(errorText(t, err)),
  });
}

const DEFAULT_PRECISION = 2;

/** Sentence, prices (with the pair precision) and time of a notification in the current locale. */
export function useNotificationFormat() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const symbols = useSymbols();
  const precision = useMemo(() => new Map((symbols.data ?? []).map((s) => [s.symbol, s.pricePrecision])), [symbols.data]);
  const price = useCallback((symbol: string, v: number) => fmt.price(v, precision.get(symbol) ?? DEFAULT_PRECISION), [fmt, precision]);
  /** "BTCUSDT rose above 70,000.00 (now 70,012.50)" (API.md §5: notifications.ALERT_TRIGGERED.ABOVE/BELOW). */
  const alertText = useCallback(
    (p: AlertTriggeredPayload) =>
      t(`notifications.ALERT_TRIGGERED.${p.condition}`, {
        symbol: p.symbol,
        targetPrice: price(p.symbol, p.targetPrice),
        triggeredPrice: price(p.symbol, p.triggeredPrice),
      }),
    [t, price],
  );
  const text = useCallback((n: Notification) => (n.type === 'ALERT_TRIGGERED' ? alertText(n.payload) : communityText(t, n)), [t, alertText]);
  return { price, text, dateTime: fmt.dateTime };
}
