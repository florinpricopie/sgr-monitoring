import type { ModeState } from '../../src/shared/domain/mode-state';
import { createDatabaseService } from '../support/postgres-fixture';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CommandTransactions } from '../../src/infrastructure/database/command-transactions';
import { PostgresCommandRepository } from '../../src/features/commands/infrastructure/postgres-command.repository';
import { PostgresTelemetryRepository } from '../../src/features/telemetry/infrastructure/postgres-telemetry.repository';
import { created, createDatabase, createDatabaseUrl, getDetail, finalize, outbox, changes, moveDeadlineToNow } from '../support/persistence';

test('mode ordering survives retries, telemetry before confirmation and legacy results', async t => {
  const database = await createDatabase(t);
  const deviceId = 'sgr-01';
  const commands = new PostgresCommandRepository(database, new CommandTransactions(outbox(database)));
  const telemetry = new PostgresTelemetryRepository(outbox(database));
  const read = () => getDetail(database, deviceId);
  const snapshot = async (version: number, mode: ModeState["mode"]) => {
    const command = created(await commands.create(deviceId, { type: 'setMode', mode }, 10));
    return { version, mode, commandId: command.commandId, freezeReason: null };
  };
  const report = (readingId: string, modeState?: ModeState) => telemetry.record({
    deviceId, readingId, modeState, fillPercent: 40, incidentLocked: false, measuredAt: new Date().toISOString(),
  });
  const apply = (state: ModeState & { commandId: string }, modeState: ModeState = state) => finalize(commands, {
    deviceId, commandId: state.commandId, status: 'applied', modeState, reason: null,
  }, new Date());

  const freeze = await snapshot(1, 'maintenance');
  await apply(freeze, { ...freeze, mode: 'active' });
  assert.equal((await read()).latestCommand?.status, 'pending');
  await apply(freeze);
  assert.equal((await read()).modeVersion, 1);
  assert.equal((await read()).mode, 'maintenance');
  const resume = await snapshot(2, 'active');
  await report('wrong-reason', { ...resume, mode: 'maintenance', freezeReason: 'waitingForReturo' });
  assert.equal((await read()).modeVersion, 1);
  await report('resume', resume);
  assert.equal((await read()).latestCommand?.status, 'pending');
  assert.equal((await read()).mode, 'active');
  await apply(resume);
  assert.equal((await read()).latestCommand?.status, 'applied');
  const previous = await read();
  await report('resume', { ...freeze, version: 3 });
  assert.deepEqual(await read(), previous);
  await report('old', freeze);
  await report('conflict', { ...freeze, version: 2 });
  await report('legacy', undefined);
  const legacy = await snapshot(3, 'maintenance');
  await finalize(commands, { deviceId, commandId: legacy.commandId, status: 'applied', reason: null }, new Date());
  const current = await read();
  assert.equal(current.latestCommand?.status, 'applied');
  assert.equal(current.mode, 'active');
  assert.equal(current.modeVersion, 2);
  assert.equal(current.lastModeCommandId, resume.commandId);
  assert.ok(previous.version !== undefined);
  assert.equal(current.version, previous.version + 3);
});

test('an expired Unfreeze reconciles once with its reading and outbox snapshot, even after rollback', async t => {
  const database = await createDatabase(t);
  const deviceId = 'sgr-02';
  const commands = new PostgresCommandRepository(database, new CommandTransactions(outbox(database)));
  const telemetry = new PostgresTelemetryRepository(outbox(database));
  const mode = 'maintenance';
  const freezeReason = 'waitingForReturo';
  const freeze = created(await commands.create(deviceId, { type: 'setMode', mode, freezeReason }, 10));
  await finalize(commands, {
    commandId: freeze.commandId, deviceId, status: 'applied', reason: null,
    modeState: { version: 4, mode, freezeReason, commandId: freeze.commandId },
  }, new Date());
  const command = created(await commands.create(deviceId, { type: 'setMode', mode: 'active' }, 10));
  // Moving the deadline back also moves creation time. Preserve command chronology.
  await database.query(`
    UPDATE device_commands SET created_at = created_at - interval '20 seconds',
      expires_at = expires_at - interval '20 seconds' WHERE id = $1
  `, [freeze.commandId]);
  await moveDeadlineToNow(database, command.commandId);
  await commands.tryExpire(deviceId);
  const before = await getDetail(database, deviceId);
  assert.equal(before.latestCommand?.commandId, command.commandId);
  assert.equal(before.latestCommand?.status, 'expired');
  const events = await changes(database);
  const reading = {
    deviceId, readingId: 'unfreeze', fillPercent: 42, incidentLocked: false, measuredAt: new Date().toISOString(),
    modeState: { version: 5, mode: 'active' as const, freezeReason: null, commandId: command.commandId },
  };
  await database.query(`
    CREATE FUNCTION fail_commit() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'commit rejected'; END $$;
    CREATE CONSTRAINT TRIGGER reject_reading AFTER INSERT ON telemetry_readings
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fail_commit();
  `);
  await assert.rejects(telemetry.record(reading), /commit rejected/);
  assert.deepEqual(await getDetail(database, deviceId), before);
  assert.deepEqual(await changes(database), events);
  await database.query('DROP TRIGGER reject_reading ON telemetry_readings');
  await Promise.all([telemetry.record(reading), telemetry.record(reading)]);
  const after = await getDetail(database, deviceId);
  assert.equal(after.mode, 'active');
  assert.equal(after.freezeReason, null);
  assert.equal(after.modeVersion, 5);
  assert.equal(after.latestCommand?.status, 'expired');
  assert.ok(before.version !== undefined);
  assert.equal(after.version, before.version + 1);
  assert.deepEqual(await changes(database), [...events, 'sgr-02:summary']);
  const { rows } = await database.query("SELECT summary FROM device_change_outbox WHERE summary->>'version' = $1", [String(after.version)]);
  assert.equal(rows[0].summary.mode, 'active');
  assert.equal(rows[0].summary.latestReading?.readingId, reading.readingId);
  assert.ok(!('lastModeCommandId' in rows[0].summary));
});

test('mode version survives database service restart and delayed results cannot undo it', async t => {
  const url = await createDatabaseUrl();
  const first = createDatabaseService(url);
  const deviceId = 'sgr-01';
  const state = { version: 1, mode: 'maintenance' as const, freezeReason: null };
  let freeze;
  try {
    await first.onModuleInit();
    const commands = new PostgresCommandRepository(first, new CommandTransactions(outbox(first)));
    const command = created(await commands.create(deviceId, { type: 'setMode', mode: 'maintenance' }, 10));
    freeze = { ...state, commandId: command.commandId };
    await finalize(commands, { deviceId, commandId: command.commandId, status: 'applied', modeState: freeze, reason: null }, new Date());
  } finally {
    await first.onApplicationShutdown();
  }

  const next = createDatabaseService(url);
  t.after(() => next.onApplicationShutdown());
  await next.onModuleInit();
  assert.equal((await getDetail(next, deviceId)).modeVersion, 1);
  const commands = new PostgresCommandRepository(next, new CommandTransactions(outbox(next)));
  const command = created(await commands.create(deviceId, { type: 'setMode', mode: 'active' }, 10));
  const modeState = { version: 2, mode: 'active' as const, freezeReason: null, commandId: command.commandId };
  const telemetry = new PostgresTelemetryRepository(outbox(next));
  const report = (readingId: string, snapshot: ModeState) => telemetry.record({
    deviceId, readingId, modeState: snapshot, measuredAt: new Date().toISOString(), incidentLocked: false, fillPercent: 30,
  });
  await Promise.all([
    report('active', modeState),
    finalize(commands, { deviceId, commandId: command.commandId, status: 'applied', modeState, reason: null }, new Date()),
  ]);
  await report('late', freeze);
  await finalize(commands, { deviceId, commandId: freeze.commandId, status: 'applied', modeState: freeze, reason: null }, new Date());
  const current = await getDetail(next, deviceId);
  assert.equal(current.modeVersion, 2);
  assert.equal(current.mode, 'active');
  assert.equal(current.lastModeCommandId, command.commandId);
  assert.equal((await commands.find(deviceId, command.commandId))?.status, 'applied');
});
