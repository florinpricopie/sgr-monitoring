import { notificationSelect } from '../../../infrastructure/database/read-projections';
import { historyLimit } from '../../../shared/domain/history';
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../../infrastructure/database/database.service';
import type { DeviceNotification } from '../../../shared/domain/device-notification';
import type { NotificationRepository } from '../application/notification.repository';

@Injectable()
export class PostgresNotificationRepository implements NotificationRepository {
  constructor(private readonly database: DatabaseService) {}

  async list(): Promise<DeviceNotification[]> {
    const { rows } = await this.database.query<DeviceNotification>(`
      ${notificationSelect}
      ORDER BY occurred_at DESC, device_id, event_id
      LIMIT ${historyLimit}
    `);
    return rows;
  }
}
