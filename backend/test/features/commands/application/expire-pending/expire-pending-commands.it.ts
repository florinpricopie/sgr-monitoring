import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CommandTransactions } from '../../../../../src/infrastructure/database/command-transactions';
import { ExpirePendingCommandsHandler } from '../../../../../src/features/commands/application/expire-pending/expire-pending-commands.handler';
import { commandsFixture } from '../commands.fixture';
import { PostgresCommandRepository } from '../../../../../src/features/commands/infrastructure/postgres-command.repository';
import { PostgresDeviceRepository } from '../../../../../src/features/devices/infrastructure/postgres-device.repository';
import { created, getDetail, finalize, outbox, changes, moveDeadlineToNow } from '../../../../support/persistence';

test('expires a command in the background without applying results from another device or at the deadline', async (t) => {
  const { database, repository, creator } = await commandsFixture(t);
  const command = created(await creator.execute({ deviceId: 'sgr-01', request: { type: 'setMode', mode: 'maintenance' } }));
  const result = { commandId: command.commandId, status: 'applied', reason: null } as const;

  await finalize(repository, { ...result, deviceId: 'sgr-02' }, new Date(command.expiresAt.getTime() - 1));
  assert.equal((await repository.find('sgr-01', command.commandId))?.status, 'pending');

  const expiresAt = await moveDeadlineToNow(database, command.commandId);
  await finalize(repository, { ...result, deviceId: 'sgr-01' }, expiresAt);
  await new ExpirePendingCommandsHandler(repository).execute();
  assert.deepEqual(await repository.find('sgr-01', command.commandId), {
    commandId: command.commandId,
    type: 'setMode',
    status: 'expired',
    mode: 'maintenance',
    freezeReason: null,
    expiresAt: expiresAt.toISOString(),
    failureReason: null,
  });

  await finalize(repository, { ...result, deviceId: 'sgr-01' }, new Date(expiresAt.getTime() - 1));
  assert.equal((await repository.find('sgr-01', command.commandId))?.status, 'expired');
  const devices = await new PostgresDeviceRepository(database).list({ mode: true }, { limit: 3 });
  assert.equal(devices.find(({ id }) => id === 'sgr-01')?.mode, 'active');
  assert.equal(devices.find(({ id }) => id === 'sgr-02')?.mode, 'active');
});

test('worker defers to an on-time result even when its DB transaction starts after the expiry check', async (t) => {
  const { database, creator } = await commandsFixture(t);
  const deviceId = 'sgr-03';
  const command = created(await creator.execute({ deviceId, request: { type: 'setMode', mode: 'maintenance' } }));
  const expiresAt = await moveDeadlineToNow(database, command.commandId);

  const startFinalization = Promise.withResolvers<void>();
  const firstReadReleasedLock = Promise.withResolvers<void>();
  let transactionCount = 0;
  const transactions = new CommandTransactions(outbox({
    transaction(run) {
      transactionCount++;
      if (transactionCount === 1) return startFinalization.promise.then(() => database.transaction(run));
      if (transactionCount === 2) return database.transaction(run).finally(firstReadReleasedLock.resolve);
      return database.transaction(run);
    },
  } as typeof database));
  const repository = new PostgresCommandRepository(database, transactions);

  const finalizing = finalize(repository, {
    deviceId, commandId: command.commandId.toUpperCase(), status: 'applied', reason: null,
  }, new Date(expiresAt.getTime() - 1));
  const sweep = new ExpirePendingCommandsHandler(repository).execute();
  try {
    await Promise.race([firstReadReleasedLock.promise, sweep]);
  } finally {
    startFinalization.resolve();
  }

  await finalizing;
  await sweep;
  assert.equal((await repository.find(deviceId, command.commandId))?.status, 'applied');
  const device = await new PostgresDeviceRepository(database).findById(deviceId, { mode: true });
  assert.equal(device?.mode, 'maintenance');
});

test('reads leave overdue commands unchanged until the worker expires them exactly once', async (t) => {
  const { database, repository: commands } = await commandsFixture(t);
  const command = created(await commands.create('sgr-01', { type: 'replaceBag' }, 10));
  await moveDeadlineToNow(database, command.commandId);
  const latest = async () => (await getDetail(database, 'sgr-01')).latestCommand;
  assert.equal((await latest())?.status, 'pending');
  assert.equal((await commands.find('sgr-01', command.commandId))?.status, 'pending');
  assert.deepEqual(await changes(database), ['sgr-01:detail']);
  const worker = new ExpirePendingCommandsHandler(commands);
  await Promise.all([worker.execute(), worker.execute()]);
  assert.equal((await latest())?.status, 'expired');
  assert.deepEqual(await changes(database), ['sgr-01:detail', 'sgr-01:detail']);
  const next = await commands.create('sgr-01', { type: 'resolveIncident' }, 10);
  assert.equal((await latest())?.commandId, created(next).commandId);
  assert.equal((await commands.find('sgr-01', command.commandId))?.status, 'expired');
  assert.equal((await changes(database)).length, 3);
});

test('expiry skips a locked device and processes it on the next pass', { timeout: 10000 }, async t => {
  const { database, repository: commands } = await commandsFixture(t);
  const worker = new ExpirePendingCommandsHandler(commands);
  const first = created(await commands.create('sgr-01', { type: 'replaceBag' }, 10));
  const second = created(await commands.create('sgr-02', { type: 'replaceBag' }, 10));
  await moveDeadlineToNow(database, first.commandId);
  await moveDeadlineToNow(database, second.commandId);
  await database.transaction(async client => {
    await client.query("SELECT id FROM devices WHERE id = 'sgr-01' FOR UPDATE");
    await worker.execute();
    assert.equal((await commands.find(first.deviceId, first.commandId))?.status, 'pending');
    assert.equal((await commands.find(second.deviceId, second.commandId))?.status, 'expired');
    assert.equal((await getDetail(database, first.deviceId)).latestCommand?.status, 'pending');
  });
  await worker.execute();
  assert.equal((await commands.find(first.deviceId, first.commandId))?.status, 'expired');
});
