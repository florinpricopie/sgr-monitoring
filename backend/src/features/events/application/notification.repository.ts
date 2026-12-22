import type { DeviceNotification } from '../../../shared/domain/device-notification';

export abstract class NotificationRepository {
  abstract list(): Promise<DeviceNotification[]>;
}
