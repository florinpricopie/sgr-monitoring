import type { PoolClient } from 'pg';
import type { DeviceNotification } from '../../../shared/domain/device-notification';
import type { EventInsertResult, EventRepository, EventTarget } from '../application/event.repository';
import type { DeviceEvent } from '../domain/device-event';

export class PostgresEventRepository implements EventRepository {
  constructor(private readonly client: PoolClient, private readonly deviceId: string) {}

  async insertEvent(event: DeviceEvent): Promise<EventInsertResult> {
    const { rows: [row] } = await this.client.query<EventTarget & { inserted: boolean }>(`
      WITH event_target AS (
        SELECT devices.id AS device_id, device_event_types.id AS type_id,
               devices.owner_language AS "ownerLanguage", devices.location_name AS location,
               device_event_types.code AS "eventCode", devices.owner_email AS "ownerEmail"
        FROM devices
        CROSS JOIN device_event_types
        WHERE devices.id = $1 AND device_event_types.id = $3
      ), recorded AS (
        INSERT INTO device_events (device_id, event_id, type_id, occurred_at)
        SELECT device_id, $2, type_id, $4 FROM event_target
        ON CONFLICT (device_id, event_id) DO NOTHING
        RETURNING event_id
      )
      SELECT "eventCode", "ownerEmail", "ownerLanguage", location, EXISTS (SELECT 1 FROM recorded) AS inserted
      FROM event_target
    `, [this.deviceId, event.eventId, event.typeId, event.occurredAt]);

    if (!row) return { kind: 'unknown' };
    const { inserted, ...target } = row;
    return inserted ? { kind: 'inserted', target } : { kind: 'duplicate' };
  }

  async insertNotification(notification: Omit<DeviceNotification, 'deviceId'>): Promise<void> {
    const { eventId, recipient, occurredAt, language, subject, body, translation } = notification;
    await this.client.query(`
      INSERT INTO simulated_device_emails
        (device_id, event_id, recipient, occurred_at, language, subject, body, translation)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    `, [this.deviceId, eventId, recipient, occurredAt, language, subject, body, translation]);
  }
}
