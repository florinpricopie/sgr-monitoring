import type { TestContext } from 'node:test';
import type { DatabaseService } from '../../src/infrastructure/database/database.service';
import assert from 'node:assert/strict';
import type { CreationResult, CommandFinalizer, CommandResult } from '../../src/features/commands/application/command.repository';
import { after, before } from 'node:test';
import { startPostgresFixture } from './postgres-fixture';
import { FinalizeCommandHandler } from '../../src/features/commands/application/finalize/finalize-command.handler';
import { GetDeviceDetailHandler } from '../../src/features/devices/application/get-device-detail/get-device-detail.handler';
import { PostgresDeviceRepository } from '../../src/features/devices/infrastructure/postgres-device.repository';
import { DeviceChangeOutbox } from '../../src/infrastructure/database/device-change-outbox';

let postgres: Awaited<ReturnType<typeof startPostgresFixture>>;

before(async () => {
  postgres = await startPostgresFixture();
});

after(() => postgres?.stop());

export const summarySelection = {
  version: true, locationName: true, latitude: true, longitude: true, mode: true,
  modeName: true, freezeReason: true, latestReading: true,
};

async function getDetail(database: DatabaseService, deviceId: string) {
  const repository = new PostgresDeviceRepository(database);
  const detail = await new GetDeviceDetailHandler(repository).execute({ deviceId }, {
    ...summarySelection, ownerLanguage: true, modeVersion: true, lastModeCommandId: true,
    latestCommand: true, events: true, notifications: true,
  });
  assert.ok(detail);
  return detail;
}

function finalize(repository: CommandFinalizer, result: CommandResult, receivedAt: Date) {
  return new FinalizeCommandHandler(repository).execute({ result, receivedAt });
}

function outbox(database: DatabaseService) {
  return new DeviceChangeOutbox(database, { publish: async () => {} });
}

async function changes(database: DatabaseService) {
  const { rows } = await database.query('SELECT device_id, summary FROM device_change_outbox ORDER BY device_id, summary NULLS FIRST');
  return rows.map(row => `${row.device_id}:${row.summary ? 'summary' : 'detail'}`);
}

async function moveDeadlineToNow(database: DatabaseService, commandId: string) {
  const { rows: [{ expiresAt }] } = await database.query(`
    WITH clock AS (SELECT date_trunc('milliseconds', clock_timestamp()) AS deadline)
    UPDATE device_commands
    SET created_at = deadline - interval '10 seconds', expires_at = deadline
    FROM clock
    WHERE id = $1
    RETURNING expires_at AS "expiresAt"
  `, [commandId]);
  return expiresAt;
}

export const createDatabase = (t: TestContext) => postgres.createDatabase(t);
export const createDatabaseUrl = () => postgres.createDatabaseUrl();

export {
  getDetail,
  finalize,
  outbox,
  changes,
  moveDeadlineToNow,
};

export function created(result: CreationResult | { kind: 'invalid-command' }) {
  assert.equal(result.kind, 'created');
  return result.command;
}
