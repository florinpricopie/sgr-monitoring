import { Controller, Get, Header } from '@nestjs/common';
import type { DeviceNotification } from '../../../shared/domain/device-notification';
import { GetNotificationsHandler } from '../application/get-notifications/get-notifications.handler';

@Controller('devices/notifications')
export class DeviceNotificationsController {
  constructor(private readonly notifications: GetNotificationsHandler) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(): Promise<DeviceNotification[]> {
    return this.notifications.execute();
  }
}
