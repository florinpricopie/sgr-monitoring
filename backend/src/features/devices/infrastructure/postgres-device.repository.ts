import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../../infrastructure/database/database.service';
import { withFailureCode } from '../../../shared/domain/command-status';
import type { DeviceListOptions, DeviceReadModel, DeviceRepository, DeviceSelection } from '../application/device.repository';
import { historyRevision, latestCommand, latestReading, recentEvents, recentNotifications } from './device-projections';

// Only these static names and expressions enter SQL. Each relation has its own ordered window.
const projections: Record<keyof DeviceSelection, string> = {
  version: 'd.summary_version',
  locationName: 'd.location_name',
  latitude: 'd.latitude',
  longitude: 'd.longitude',
  mode: 'm.code',
  modeName: 'm.name',
  freezeReason: 'd.freeze_reason',
  ownerLanguage: 'd.owner_language',
  modeVersion: 'd.mode_version::float8',
  lastModeCommandId: 'd.last_mode_command_id',
  historyRevision,
  latestReading: `(SELECT row_to_json(r) FROM (${latestReading}) r)`,
  latestCommand: `(SELECT row_to_json(c) FROM (${latestCommand}) c)`,
  events: `ARRAY(SELECT row_to_json(e) FROM (${recentEvents}) e)`,
  notifications: `ARRAY(SELECT row_to_json(n) FROM (${recentNotifications}) n)`,
};

@Injectable()
export class PostgresDeviceRepository implements DeviceRepository {
  constructor(private readonly database: DatabaseService) {}

  list(selection: DeviceSelection, { afterId, limit }: DeviceListOptions) {
    return afterId === undefined
      ? this.read(selection, 'ORDER BY d.id LIMIT $1', [limit])
      : this.read(selection, 'WHERE d.id > $1 ORDER BY d.id LIMIT $2', [afterId, limit]);
  }

  async findById(deviceId: string, selection: DeviceSelection): Promise<DeviceReadModel | null> {
    const rows = await this.read(selection, 'WHERE d.id = $1', [deviceId]);
    return rows[0] ?? null;
  }

  private async read(selection: DeviceSelection, clause: string, params: unknown[]) {
    const columns = ['d.id'];
    for (const field of Object.keys(projections) as (keyof DeviceSelection)[]) {
      if (selection[field]) columns.push(`${projections[field]} AS "${field}"`);
    }
    const modes = selection.mode || selection.modeName ? 'JOIN device_modes m ON m.id = d.mode_id' : '';
    const { rows } = await this.database.query<DeviceReadModel>(`
      SELECT ${columns.join(', ')}
      FROM devices d ${modes}
      ${clause}
    `, params);
    for (const row of rows) {
      if (row.latestCommand) row.latestCommand = withFailureCode(row.latestCommand);
    }
    return rows;
  }
}
