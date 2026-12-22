import type { TestContext } from 'node:test';
import { RecordTelemetryHandler } from '../../../../src/features/telemetry/application/record/record-telemetry.handler';
import { PostgresTelemetryRepository } from '../../../../src/features/telemetry/infrastructure/postgres-telemetry.repository';
import { PostgresDeviceRepository } from '../../../../src/features/devices/infrastructure/postgres-device.repository';
import { createDatabase, outbox } from '../../../support/persistence';

export async function telemetryFixture(t: TestContext) {
  const database = await createDatabase(t);
  const recorder = new RecordTelemetryHandler(new PostgresTelemetryRepository(outbox(database)));
  const devices = new PostgresDeviceRepository(database);
  return { database, recorder, devices };
}
