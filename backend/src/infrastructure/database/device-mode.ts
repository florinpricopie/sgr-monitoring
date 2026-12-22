import { Logger } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { reconcileMode } from '../../shared/application/device-mode/device-mode-reconciliation.rules';
import type { ModeState } from '../../shared/domain/mode-state';

const logger = new Logger('DeviceMode');

// Both callers hold the device row lock until the outbox transaction commits.
// A conflict leaves mode untouched without discarding independent fill measurements.
export async function recordMode(client: PoolClient, deviceId: string, incoming: ModeState) {
  const { rows: [stored] } = await client.query<Omit<ModeState, 'version'> & { version: number | null }>(`
    SELECT m.code AS mode, d.freeze_reason AS "freezeReason",
           d.mode_version::float8 AS version, d.last_mode_command_id AS "commandId"
    FROM devices d JOIN device_modes m ON m.id = d.mode_id WHERE d.id = $1
  `, [deviceId]);
  const decision = reconcileMode(stored.version === null ? null : { ...stored, version: stored.version }, incoming);
  if (decision === 'conflict') logger.warn(`Conflicting mode version ${incoming.version} for ${deviceId}`);
  if (decision !== 'advance') return false;

  // A report may precede the result or follow expiry. Verify its origin and exact intent.
  const { rowCount } = await client.query(`
    UPDATE devices d SET mode_version = $2, last_mode_command_id = $3,
                         mode_id = m.id, freeze_reason = $5
    FROM device_modes m
    WHERE d.id = $1 AND m.code = $4 AND ($3::uuid IS NULL OR EXISTS (
      SELECT 1 FROM device_commands c
      WHERE c.device_id = d.id AND c.id = $3 AND c.command_type = 'setMode'
        AND c.mode_id = m.id AND c.freeze_reason IS NOT DISTINCT FROM $5
        AND c.status_id <> 3
    ))
  `, [deviceId, incoming.version, incoming.commandId, incoming.mode, incoming.freezeReason]);
  if (!rowCount) logger.warn(`Unmatched mode report for ${deviceId} at version ${incoming.version}`);
  return Boolean(rowCount) && (stored.mode !== incoming.mode || stored.freezeReason !== incoming.freezeReason);
}
