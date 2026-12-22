import assert from 'node:assert/strict';
import { test } from 'node:test';
import { created, finalize, changes, moveDeadlineToNow } from '../../../../support/persistence';
import { commandsFixture } from '../commands.fixture';

test('accepts one concurrent Freeze and persists its confirmed mode and reason', async (t) => {
  const { database, repository, creator, published, deviceById } = await commandsFixture(t);
  const deviceId = 'sgr-02';
  const request = { type: 'setMode', mode: 'maintenance', freezeReason: 'waitingForReturo' };

  const results = await Promise.all([creator.execute({ deviceId, request }), creator.execute({ deviceId, request })]);
  assert.deepEqual(results.map(({ kind }) => kind).sort(), ['conflict', 'created']);
  const accepted = results.find(result => result.kind === 'created');
  assert.ok(accepted);
  const { commandId, expiresAt } = accepted.command;
  assert.equal(results.find(result => result.kind === 'conflict')?.commandId, commandId);
  assert.equal(published.length, 1);
  assert.equal((await repository.find(deviceId, commandId))?.status, 'pending');
  assert.equal((await deviceById(deviceId))?.mode, 'active');

  assert.equal((await changes(database)).length, 1);
  const receivedAt = new Date(expiresAt.getTime() - 1);
  await finalize(repository, { deviceId, commandId, status: 'applied', reason: null }, receivedAt);
  await finalize(repository, { deviceId, commandId, status: 'failed', reason: 'Duplicate result' }, receivedAt);
  assert.deepEqual(await changes(database), [
    'sgr-02:detail', 'sgr-02:summary',
  ]);

  const command = await repository.find(deviceId, commandId);
  assert.equal(command?.status, 'applied');
  assert.equal(command?.failureReason, null);
  const device = await deviceById(deviceId);
  assert.equal(device?.mode, 'maintenance');
  assert.equal(device?.freezeReason, 'waitingForReturo');
});

test('releases the slot when a new command arrives after the previous deadline', async (t) => {
  const { database, repository, creator, recovery, published, deviceById } = await commandsFixture(t);
  const deviceId = 'sgr-02';
  const oldCommand = created(await creator.execute({ deviceId, request: {
    type: 'setMode', mode: 'maintenance', freezeReason: 'waitingForReturo',
  } }));
  await moveDeadlineToNow(database, oldCommand.commandId);

  await recovery.execute();
  assert.equal(published.length, 1);

  const replacement = await creator.execute({ deviceId, request: { type: 'replaceBag' } });
  assert.equal((await changes(database)).length, 2);
  assert.equal(replacement.kind, 'created');
  assert.notEqual(replacement.command.commandId, oldCommand.commandId);
  assert.equal(published.length, 2);
  assert.equal((await repository.find(deviceId, oldCommand.commandId))?.status, 'expired');
  assert.equal((await repository.find(deviceId, replacement.command.commandId))?.status, 'pending');
  const device = await deviceById(deviceId);
  assert.equal(device?.mode, 'active');
  assert.equal(device?.freezeReason, null);
});

test('a deferred PostgreSQL failure at commit rolls back creation without publishing', async (t) => {
  const { database, creator, published } = await commandsFixture(t);
  await database.query(`
    CREATE FUNCTION fail_commit() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'commit rejected'; END $$;
    CREATE CONSTRAINT TRIGGER reject_command AFTER INSERT ON device_commands
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fail_commit();
  `);
  await assert.rejects(creator.execute({ deviceId: 'sgr-01', request: { type: 'replaceBag' } }), /commit rejected/);
  assert.equal((await changes(database)).length, 0);
  assert.equal(published.length, 0);
  assert.equal((await database.query('SELECT * FROM device_commands')).rowCount, 0);
});
