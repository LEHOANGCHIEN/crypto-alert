import type { NotificationType } from '@prisma/client';
import type { AlertCondition } from '../alerts/alert-match';

/** API.md §2 `AlertTriggeredPayload` (stored as JSON in `notifications.payload`, never sentences). */
export type AlertTriggeredPayload = {
  alertId: number;
  symbol: string;
  condition: AlertCondition;
  targetPrice: number;
  triggeredPrice: number;
};

export type CommunityNotificationType = Exclude<NotificationType, 'ALERT_TRIGGERED'>;
/** API.md §2 `CommunityPayload`: what the frontend needs for a sentence and a link. Never ids or emails of people. */
export type CommunityPayload = {
  actor?: { username: string; displayName: string };
  target?: { type: 'idea' | 'mind'; id: number; title?: string; symbol: string; commentId?: number };
  excerpt?: string;
  status?: 'hidden' | 'removed';
};

type Stored<T, P> = { id: number; type: T; payload: P; readAt: Date | null; createdAt: Date };
/** API.md §2 `Notification` before global serialisation (Date → ISO string). */
export type NotificationRecord = Stored<'ALERT_TRIGGERED', AlertTriggeredPayload> | Stored<CommunityNotificationType, CommunityPayload>;

/** A community notification to be written. Of two with the same key for one person only the first is ever written. */
export type NewNotification = { userId: number; type: CommunityNotificationType; payload: CommunityPayload; dedupeKey?: string };
export type WrittenNotification = { userId: number; notification: NotificationRecord };

export const notificationSelect = { id: true, type: true, payload: true, readAt: true, createdAt: true } as const;
