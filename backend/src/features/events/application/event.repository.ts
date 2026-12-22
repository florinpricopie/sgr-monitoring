import type { DeviceNotification, NotificationLanguage } from '../../../shared/domain/device-notification';
import type { DeviceEvent } from '../domain/device-event';

export interface EventTarget {
  eventCode: string;
  ownerEmail: string | null;
  ownerLanguage: NotificationLanguage;
  location: string;
}

export type EventInsertResult =
  | { kind: 'unknown' }
  | { kind: 'duplicate' }
  | { kind: 'inserted'; target: EventTarget };

export interface EventRepository {
  insertEvent(event: DeviceEvent): Promise<EventInsertResult>;
  insertNotification(notification: Omit<DeviceNotification, 'deviceId'>): Promise<void>;
}
