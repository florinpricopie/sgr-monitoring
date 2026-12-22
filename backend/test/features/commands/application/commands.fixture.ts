import type { TestContext } from 'node:test';
import type { CreatedCommand } from '../../../../src/features/commands/application/command-publisher';
import { GetCommandStatusHandler } from '../../../../src/features/commands/application/get-status/get-command-status.handler';
import { FinalizeCommandHandler } from '../../../../src/features/commands/application/finalize/finalize-command.handler';
import { CommandTransactions } from '../../../../src/infrastructure/database/command-transactions';
import { RepublishPendingHandler } from '../../../../src/features/commands/application/republish-pending/republish-pending.handler';
import { CreateCommandHandler } from '../../../../src/features/commands/application/create/create-command.handler';
import { PostgresCommandRepository } from '../../../../src/features/commands/infrastructure/postgres-command.repository';
import { PostgresDeviceRepository } from '../../../../src/features/devices/infrastructure/postgres-device.repository';
import { createDatabase, outbox } from '../../../support/persistence';

export async function commandsFixture(t: TestContext) {
  const database = await createDatabase(t);
  const repository = new PostgresCommandRepository(database, new CommandTransactions(outbox(database)));
  const devices = new PostgresDeviceRepository(database);
  const published: CreatedCommand[] = [];
  const publisher = { publish(command: CreatedCommand) { published.push(command); } };
  const creator = new CreateCommandHandler(repository, publisher);
  const recovery = new RepublishPendingHandler(repository, publisher);
  const deviceById = async (deviceId: string) => (await devices.list()).find(device => device.id === deviceId);
  const status = new GetCommandStatusHandler(repository);
  const finalizer = new FinalizeCommandHandler(repository);
  return { database, repository, creator, recovery, published, deviceById, status, finalizer };
}
