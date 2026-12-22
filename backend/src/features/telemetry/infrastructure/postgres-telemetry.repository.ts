import { recordMode } from '../../../infrastructure/database/device-mode';
import { Injectable } from '@nestjs/common';
import { DeviceChangeOutbox } from '../../../infrastructure/database/device-change-outbox';
import type { RecordTelemetryCommand } from '../application/record/record-telemetry.command';
import type { TelemetryRepository } from '../application/telemetry.repository';

@Injectable()
export class PostgresTelemetryRepository implements TelemetryRepository {
  constructor(private readonly outbox: DeviceChangeOutbox) {}

  async record(reading: RecordTelemetryCommand): Promise<void> {
    return this.outbox.transaction(reading.deviceId, async (client, markChanged) => {
      // Lock before the FK insert to avoid upgrading two concurrent key-share locks.
      if (reading.modeState) {
        await client.query('SELECT id FROM devices WHERE id = $1 FOR UPDATE', [reading.deviceId]);
      }
      const { rowCount } = await client.query(`
        INSERT INTO telemetry_readings (device_id, reading_id, fill_percent, incident_locked, measured_at)
        SELECT id, $2, $3, $4, $5
        FROM devices
        WHERE id = $1
        ON CONFLICT (device_id, reading_id) DO NOTHING
      `, [reading.deviceId, reading.readingId, reading.fillPercent, reading.incidentLocked, reading.measuredAt]);
      if (!rowCount) return;
      if (reading.modeState) await recordMode(client, reading.deviceId, reading.modeState);
      markChanged('summary');
    });
  }
}
