import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import type { NotificationList } from '../../shared/api/types';
import { dropStaleFetch, NOTIFICATIONS_KEY } from './useNotifications';

const list = (unreadCount: number): NotificationList => ({ items: [], unreadCount });

describe('dropStaleFetch', () => {
  it('a fetch that started before a change cannot overwrite the newer cache', async () => {
    const qc = new QueryClient();
    qc.setQueryData(NOTIFICATIONS_KEY, list(2));
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const inFlight = qc.fetchQuery({ queryKey: NOTIFICATIONS_KEY, staleTime: 0, queryFn: async () => (await gate, list(2)) }).catch(() => undefined);
    await dropStaleFetch(qc);
    qc.setQueryData(NOTIFICATIONS_KEY, list(0)); // e.g. "mark all read" succeeded
    release();
    await inFlight;
    expect(qc.getQueryData<NotificationList>(NOTIFICATIONS_KEY)?.unreadCount).toBe(0);
  });

  it('keeps the very first fetch (nothing loaded yet)', async () => {
    const qc = new QueryClient();
    const first = qc.fetchQuery({ queryKey: NOTIFICATIONS_KEY, queryFn: async () => list(3) });
    await dropStaleFetch(qc);
    expect((await first).unreadCount).toBe(3);
  });
});
