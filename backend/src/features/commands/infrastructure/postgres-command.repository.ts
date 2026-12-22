import { recordMode } from '../../../infrastructure/database/device-mode';
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../../infrastructure/database/database.service';
import type { CreatedCommand } from '../application/command-publisher';
import type {
  CommandExpiry, CommandFinalizer, CommandReader, FinalizationTarget, FinalizationWork, CommandRepository, CreationResult,
} from '../application/command.repository';
import type { CommandRequest } from '../domain/command';
import { withFailureCode, type CommandStatus } from '../../../shared/domain/command-status';
import { CommandTransactions } from '../../../infrastructure/database/command-transactions';

@Injectable()
export class PostgresCommandRepository implements CommandRepository, CommandReader, CommandFinalizer, CommandExpiry {
  constructor(private readonly database: DatabaseService, private readonly transactions: CommandTransactions) {}

  async create(deviceId: string, request: CommandRequest, lifetimeSeconds: number): Promise<CreationResult> {
    return this.transactions.expireAndRun<CreationResult>(deviceId, { kind: 'device-not-found' }, async (client, markChanged) => {
      const { type } = request;
      const mode = request.type === 'setMode' ? request.mode : null;
      const freezeReason = request.type === 'setMode' ? request.freezeReason ?? null : null;
      const { rows: [command] } = await client.query<Pick<CreatedCommand, 'commandId' | 'deviceId' | 'expiresAt'>>(`
        WITH clock AS (SELECT date_trunc('milliseconds', clock_timestamp()) AS created_at)
        INSERT INTO device_commands (id, device_id, command_type, mode_id, freeze_reason, status_id, created_at, expires_at)
        SELECT $1, $2, $3, (SELECT id FROM device_modes WHERE code = $4), $5,
               1, created_at, created_at + make_interval(secs => $6)
        FROM clock
        ON CONFLICT (device_id) WHERE status_id = 1 DO NOTHING
        RETURNING id AS "commandId", device_id AS "deviceId", expires_at AS "expiresAt"
      `, [randomUUID(), deviceId, type, mode, freezeReason, lifetimeSeconds]);

      if (command) {
        markChanged('detail');
        return { kind: 'created', command: { ...command, type, mode, freezeReason } };
      }

      const { rows: [pending] } = await client.query<{ commandId: string }>(`
        SELECT id AS "commandId"
        FROM device_commands
        WHERE device_id = $1 AND status_id = 1
      `, [deviceId]);
      return { kind: 'conflict', commandId: pending?.commandId };
    });
  }

  async listPending(): Promise<CreatedCommand[]> {
    const { rows } = await this.database.query<CreatedCommand>(`
      SELECT command.id AS "commandId", command.device_id AS "deviceId",
             command.command_type AS type, device_modes.code AS mode,
             command.freeze_reason AS "freezeReason", command.expires_at AS "expiresAt"
      FROM device_commands AS command
      LEFT JOIN device_modes ON device_modes.id = command.mode_id
      WHERE command.status_id = 1 AND command.expires_at > clock_timestamp()
    `);

    return rows;
  }

  async find(deviceId: string, commandId: string): Promise<CommandStatus | null> {
    const { rows: [command] } = await this.database.query<Omit<CommandStatus, 'expiresAt'> & { expiresAt: Date }>(`
      SELECT command.id AS "commandId", command_statuses.code AS status,
             command.command_type AS type, device_modes.code AS mode,
             command.freeze_reason AS "freezeReason", command.expires_at AS "expiresAt",
             command.failure_reason AS "failureReason"
      FROM device_commands AS command
      JOIN command_statuses ON command_statuses.id = command.status_id
      LEFT JOIN device_modes ON device_modes.id = command.mode_id
      WHERE command.device_id = $1 AND command.id = $2
    `, [deviceId, commandId]);

    return command ? withFailureCode({ ...command, expiresAt: command.expiresAt.toISOString() }) : null;
  }

  async overdueDevices(limit: number): Promise<string[]> {
    const { rows } = await this.database.query<{ deviceId: string }>(`
      SELECT device_id AS "deviceId" FROM device_commands
      WHERE status_id = 1 AND expires_at <= statement_timestamp()
      ORDER BY expires_at, device_id LIMIT $1
    `, [limit]);
    return rows.map(row => row.deviceId);
  }

  tryExpire(deviceId: string): Promise<void> {
    return this.transactions.tryExpire(deviceId);
  }

  withCommand(deviceId: string, commandId: string, work: FinalizationWork): Promise<void> {
    return this.transactions.finalize(deviceId, commandId, async (client, markChanged) => {
      const { rows: [target] } = await client.query<FinalizationTarget>(`
        SELECT c.command_type AS type, s.code AS status, c.expires_at AS "expiresAt"
        FROM device_commands c JOIN command_statuses s ON s.id = c.status_id
        WHERE c.device_id = $1 AND c.id = $2
      `, [deviceId, commandId]);
      if (!target) return;

      await work(target, async (result, receivedAt, applyMode) => {
        const state = result.status === 'applied' ? result.modeState : undefined;
        if (state && !applyMode) return;
        // Repeat the eligibility guards at the write boundary.
        const { rows: [finalized] } = await client.query<{ summary: boolean }>(`
          WITH finalized AS (
            UPDATE device_commands
            SET status_id = (SELECT id FROM command_statuses WHERE code = $3),
                failure_reason = $4
            WHERE device_id = $1 AND id = $2 AND status_id = 1 AND expires_at > $5
              AND ($7::text IS NULL OR (
                mode_id = (SELECT id FROM device_modes WHERE code = $7)
                AND freeze_reason IS NOT DISTINCT FROM $8
              ))
            RETURNING device_id, mode_id, freeze_reason
          ), updated_mode AS (
            UPDATE devices
            SET mode_id = finalized.mode_id, freeze_reason = finalized.freeze_reason
            FROM finalized
            WHERE devices.id = finalized.device_id AND $6::boolean AND devices.mode_version IS NULL
              AND (devices.mode_id, devices.freeze_reason) IS DISTINCT FROM (finalized.mode_id, finalized.freeze_reason)
            RETURNING devices.id
          )
          SELECT EXISTS (SELECT 1 FROM updated_mode) AS summary FROM finalized
        `, [deviceId, commandId, result.status, result.reason, receivedAt, applyMode && !state,
          state?.mode ?? null, state?.freezeReason ?? null]);
        if (!finalized) return;
        const changed = state ? await recordMode(client, deviceId, state) : finalized.summary;
        markChanged(changed ? 'summary' : 'detail');
      });
    });
  }
}
