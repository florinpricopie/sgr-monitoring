import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../../infrastructure/database/database.service';
import type { DeviceNotification } from '../../../shared/domain/device-notification';
import type { NotificationRepository } from '../application/notification.repository';

@Injectable()
export class PostgresNotificationRepository implements NotificationRepository {
  constructor(private readonly database: DatabaseService) {}

  async list(): Promise<DeviceNotification[]> {
    const { rows } = await this.database.query<DeviceNotification>(`
      SELECT event_id AS "eventId", device_id AS "deviceId", recipient, subject, body, language, translation,
             to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "occurredAt"
      FROM simulated_device_emails
      ORDER BY occurred_at DESC, device_id, event_id
      LIMIT 25
    `);
    return rows;
  }
}
