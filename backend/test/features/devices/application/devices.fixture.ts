import type { TestContext } from 'node:test';
import { randomUUID } from 'node:crypto';
import { GetDevicesHandler } from '../../../../src/features/devices/application/get-devices/get-devices.handler';
import { GetDeviceDetailHandler } from '../../../../src/features/devices/application/get-device-detail/get-device-detail.handler';
import { UpdateOwnerLanguageHandler } from '../../../../src/features/devices/application/update-owner-language/update-owner-language.handler';
import { PostgresDeviceRepository } from '../../../../src/features/devices/infrastructure/postgres-device.repository';
import { CommandTransactions } from '../../../../src/infrastructure/database/command-transactions';
import { PostgresCommandRepository } from '../../../../src/features/commands/infrastructure/postgres-command.repository';
import { PostgresOwnerLanguageWriter } from '../../../../src/features/devices/infrastructure/postgres-owner-language.writer';
import { PostgresDeviceReadUnitOfWork } from '../../../../src/features/devices/infrastructure/postgres-device-read-unit-of-work';
import { RecordDeviceEventHandler } from '../../../../src/features/events/application/record/record-device-event.handler';
import { PostgresEventUnitOfWork } from '../../../../src/features/events/infrastructure/postgres-event-unit-of-work';
import { created, createDatabase, outbox, moveDeadlineToNow } from '../../../support/persistence';

export async function devicesFixture(t: TestContext) {
  const database = await createDatabase(t);
  const relay = outbox(database);
  const snapshots = new PostgresDeviceReadUnitOfWork(database);
  const catalog = new GetDevicesHandler(new PostgresDeviceRepository(database));
  const details = new GetDeviceDetailHandler(snapshots);
  const updateLanguage = new UpdateOwnerLanguageHandler(new PostgresOwnerLanguageWriter(relay));

  async function overdueCommand(deviceId: string) {
    const commands = new PostgresCommandRepository(database, new CommandTransactions(relay));
    const { commandId } = created(await commands.create(deviceId, { type: 'replaceBag' }, 10));
    await moveDeadlineToNow(database, commandId);
    return { commands, commandId };
  }

  async function recordIncidents(deviceId: string, count: number) {
    const recorder = new RecordDeviceEventHandler(new PostgresEventUnitOfWork(relay));
    for (let i = 0; i < count; i++) {
      await recorder.execute({
        deviceId, typeId: 3, eventId: randomUUID(),
        occurredAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
      });
    }
  }

  return { database, catalog, details, updateLanguage, snapshots, overdueCommand, recordIncidents };
}
