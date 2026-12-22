import type { EventTarget } from '../event.repository';

export class RecordDeviceEventRules {
  static notificationRecipient(target: EventTarget): string | null {
    return target.eventCode === 'suspectedTampering' ? target.ownerEmail : null;
  }
}
