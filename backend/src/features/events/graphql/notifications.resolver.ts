import { Injectable } from '@nestjs/common';
import { GetNotificationsHandler } from '../application/get-notifications/get-notifications.handler';

@Injectable()
export class NotificationsResolver {
  constructor(private readonly inbox: GetNotificationsHandler) {}

  notifications() {
    return this.inbox.execute();
  }
}
