import type { DeviceChange } from '../../src/shared/application/device-change-publisher';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CommandTransactions } from '../../src/infrastructure/database/command-transactions';
import { PostgresCommandRepository } from '../../src/features/commands/infrastructure/postgres-command.repository';
import { PostgresDeviceRepository } from '../../src/features/devices/infrastructure/postgres-device.repository';
import { PostgresTelemetryRepository } from '../../src/features/telemetry/infrastructure/postgres-telemetry.repository';
import { DeviceChangeOutbox } from '../../src/infrastructure/database/device-change-outbox';
import { created, createDatabase, getDetail, finalize, outbox, changes, summarySelection } from '../support/persistence';

test('an outbox insert failure rolls back the reading, and disabling SQS leaves no backlog', async t => {
  const database = await createDatabase(t);
  const reading = {
    deviceId: 'sgr-01', readingId: 'reading-1', measuredAt: new Date().toISOString(),
    fillPercent: 45, incidentLocked: false,
  };
  await database.query('ALTER TABLE device_change_outbox ADD CONSTRAINT reject_change CHECK (false)');
  await assert.rejects(new PostgresTelemetryRepository(outbox(database)).record(reading), {
    constraint: 'reject_change',
  });
  assert.equal((await database.query('SELECT * FROM telemetry_readings')).rowCount, 0);
  await new PostgresTelemetryRepository(new DeviceChangeOutbox(database, null)).record(reading);
  assert.equal((await database.query('SELECT * FROM telemetry_readings')).rowCount, 1);
  assert.deepEqual(await changes(database), []);
});

test('a failed delivery survives restart and only one relay claims the same available message', async t => {
  const database = await createDatabase(t);
  const attempts: DeviceChange[] = [];
  const first = new DeviceChangeOutbox(database, {
    async publish(change) { attempts.push(change); throw new Error('offline'); },
  });
  const commands = new PostgresCommandRepository(database, new CommandTransactions(first));
  await commands.create('sgr-02', { type: 'replaceBag' }, 10);
  await assert.rejects(first.deliverOne(), /offline/);
  assert.deepEqual(await changes(database), ['sgr-02:detail']);
  assert.equal(await first.deliverOne(), false);

  const restarted = new DeviceChangeOutbox(database, {
    async publish(change) { attempts.push(change); },
  });
  await database.query('UPDATE device_change_outbox SET available_at = now()');
  const results = await Promise.all([restarted.deliverOne(), restarted.deliverOne()]);
  assert.deepEqual(results.sort(), [false, true]);
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0].deviceId, 'sgr-02');
  assert.deepEqual(attempts[1], attempts[0]);
  assert.deepEqual(await changes(database), []);
});

test('outbox keeps the exact versioned HTTP summary at each commit, including retries', async t => {
  const database = await createDatabase(t);
  const sent: DeviceChange[] = [];
  const relay = new DeviceChangeOutbox(database, {
    async publish(change) {
      const firstAttempt = !sent.some(previous => previous.id === change.id);
      sent.push(change);
      if (firstAttempt && change.summary?.version === 1) {
        throw new Error('offline');
      }
    },
  });
  const telemetry = new PostgresTelemetryRepository(relay);
  const transactions = new CommandTransactions(relay);
  const commands = new PostgresCommandRepository(database, transactions);
  const devices = new PostgresDeviceRepository(database);
  const deviceId = 'sgr-01';
  const reading = {
    deviceId, readingId: 'snapshot', fillPercent: 70, incidentLocked: false,
    measuredAt: '2026-02-01T10:01:02.345Z',
  };
  await telemetry.record(reading);
  await telemetry.record(reading);
  const [first, other] = await devices.list(summarySelection, { limit: 3 });
  assert.equal(first.version, 1);
  assert.equal(other.version, 0);
  await assert.rejects(async () => {
    while (await relay.deliverOne()) {}
  }, /offline/);
  const command = created(await commands.create(deviceId, { type: 'setMode', mode: 'maintenance' }, 10));
  assert.equal((await getDetail(database, deviceId)).version, 1);
  await finalize(commands, { ...command, status: 'applied', reason: null }, new Date());
  const [second] = await devices.list(summarySelection, { limit: 3 });
  assert.equal(second.version, 2);
  assert.equal(second.mode, 'maintenance');
  await database.query('UPDATE device_change_outbox SET available_at = now()');
  while (await relay.deliverOne()) {}
  // Three committed changes plus one retry, regardless of the number of views.
  assert.equal(sent.length, 4);
  assert.equal(new Set(sent.map(event => event.id)).size, 3);
  assert.ok(sent.every(event => event.type === 'device.changed' && event.deviceId === deviceId));
  const retries = sent.filter(event => event.summary?.version === 1);
  assert.equal(retries.length, 2);
  assert.deepEqual(retries[0], retries[1]);
  assert.deepEqual(retries[0].summary, first);
  assert.deepEqual(sent.find(event => event.summary?.version === 2)?.summary, second);
  const detail = sent.find(event => !event.summary);
  assert.ok(detail);
  assert.deepEqual(detail, { type: 'device.changed', deviceId, id: detail.id });
});
