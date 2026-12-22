import type { NotificationRepository } from '../notification.repository';

export class GetNotificationsHandler {
  constructor(private readonly notifications: NotificationRepository) {}

  execute() {
    return this.notifications.list();
  }
}
