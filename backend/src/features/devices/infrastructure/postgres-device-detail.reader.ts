import type { PoolClient } from 'pg';
import { withFailureCode, type CommandStatus } from '../../../shared/domain/command-status';
import type { DeviceDetail } from '../application/device.repository';
import type { DeviceDetailReader, DeviceOverview } from '../application/get-device-detail/device-read-unit-of-work';

const historyLimit = 25;

export class PostgresDeviceDetailReader implements DeviceDetailReader {
  constructor(private readonly client: PoolClient, private readonly deviceId: string) {}

  async getSummary(): Promise<DeviceOverview | null> {
    const { rows } = await this.client.query<DeviceOverview>(`
      SELECT summary.*, device.owner_language AS "ownerLanguage",
             device.mode_version::float8 AS "modeVersion", device.last_mode_command_id AS "lastModeCommandId"
      FROM device_summaries summary JOIN devices device ON device.id = summary.id
      WHERE summary.id = $1
    `, [this.deviceId]);
    return rows[0] ?? null;
  }

  async getLatestCommand(): Promise<CommandStatus | null> {
    const { rows: [command] } = await this.client.query<Omit<CommandStatus, 'expiresAt'> & { expiresAt: Date }>(`
      SELECT c.id AS "commandId", c.command_type AS type, s.code AS status,
             m.code AS mode, c.freeze_reason AS "freezeReason", c.failure_reason AS "failureReason",
             c.expires_at AS "expiresAt"
      FROM device_commands c
      JOIN command_statuses s ON s.id = c.status_id
      LEFT JOIN device_modes m ON m.id = c.mode_id
      WHERE c.device_id = $1
      ORDER BY c.created_at DESC, c.id DESC LIMIT 1
    `, [this.deviceId]);
    return command ? withFailureCode({ ...command, expiresAt: command.expiresAt.toISOString() }) : null;
  }

  async getRecentEvents(): Promise<DeviceDetail['events']> {
    const { rows } = await this.client.query<DeviceDetail['events'][number]>(`
      SELECT event_id AS "eventId", type_id AS "typeId",
             to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "occurredAt"
      FROM device_events WHERE device_id = $1
      ORDER BY occurred_at DESC, event_id DESC LIMIT $2
    `, [this.deviceId, historyLimit]);
    return rows;
  }

  async getRecentNotifications(): Promise<DeviceDetail['notifications']> {
    const { rows } = await this.client.query<DeviceDetail['notifications'][number]>(`
      SELECT device_id AS "deviceId", event_id AS "eventId", recipient, subject, body, language, translation,
             to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "occurredAt"
      FROM simulated_device_emails WHERE device_id = $1
      ORDER BY occurred_at DESC, event_id LIMIT $2
    `, [this.deviceId, historyLimit]);
    return rows;
  }
}
