import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client } from 'pg';
import { graphqlFixture } from './reads.fixture';

import { adminQuery } from './admin-queries';

test('full detail keeps its snapshot if mail changes during the SELECT', async t => {
  const { db, read } = await graphqlFixture(t);
  const { query, variables } = adminQuery('DeviceDetail');
  const initial = await read(query, variables);
  assert.ok(initial.data.device.historyRevision);
  // Pause the real SELECT after PostgreSQL takes its snapshot, using only the fixture database.
  await db.query(`
    ALTER TABLE devices RENAME TO original_devices;
    CREATE VIEW devices AS SELECT s.* FROM original_devices s
    CROSS JOIN (SELECT pg_advisory_xact_lock(5152)) gate
  `);
  let reading!: ReturnType<typeof read>;
  await db.transaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(5152)');
    reading = read(query, variables);
    await t.waitFor(async () => {
      const locks = await client.query(`
        SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND objid = 5152 AND NOT granted
      `);
      assert.equal(locks.rowCount, 1);
    }, { timeout: 2000, interval: 10 });
    await client.query("UPDATE simulated_device_emails SET subject = 'Changed'");
  });
  assert.deepEqual(await reading, initial);
  const next = await read(query, variables);
  assert.notEqual(next.data.device.historyRevision, initial.data.device.historyRevision);
  assert.equal(next.data.device.notifications[0].subject, 'Changed');
});

test('inbox and detail return only the 25 most recent entries in descending order', async t => {
  const { db, read } = await graphqlFixture(t);
  await db.query(`
    WITH history AS (
      INSERT INTO device_events (device_id, event_id, occurred_at, type_id)
      SELECT 'sgr-03', gen_random_uuid(), timestamptz '2026-02-01T00:00:00Z' + n * interval '1 minute', 3
      FROM generate_series(1, 26) AS n
      RETURNING device_id, event_id, occurred_at
    )
    INSERT INTO simulated_device_emails (device_id, event_id, occurred_at, recipient, subject, body)
    SELECT device_id, event_id, occurred_at, 'owner@example.test', 'Alert', 'Door' FROM history
  `);
  const query = `{
    device(id: "sgr-03") { events { occurredAt } notifications { occurredAt translation { language } } }
    notifications { occurredAt translation { language } }
  }`;
  const events = Array.from({ length: 25 }, (_, i) => ({ occurredAt: new Date(Date.UTC(2026, 1, 1, 0, 26 - i)).toISOString() }));
  const mail = events.map(event => ({ ...event, translation: null }));
  assert.deepEqual(await read(query), { data: { device: { events, notifications: mail }, notifications: mail } });
  const batch = await read(`{
    devicesConnection(first: 3) {
      nodes { events { occurredAt } notifications { occurredAt translation { language } } }
    }
  }`);
  assert.deepEqual(batch.data.devicesConnection.nodes[2], { events, notifications: mail });
  assert.deepEqual(batch.data.devicesConnection.nodes[0], { events: [], notifications: [] });
});

test('Admin detects late events and mail-only changes with no command or telemetry change', async t => {
  const { db, read } = await graphqlFixture(t);
  const sql = t.mock.method(Client.prototype, 'query');
  async function load(name: Parameters<typeof adminQuery>[0]) {
    sql.mock.resetCalls();
    const { query, variables } = adminQuery(name);
    const result = await read(query, variables);
    assert.equal(sql.mock.callCount(), 1);
    if (name === 'DeviceStatus') {
      assert.doesNotMatch(String(sql.mock.calls[0].arguments[0]), /recipient|body|AS "events"|AS "notifications"/);
    }
    assert.equal(result.errors, undefined);
    assert.ok(result.data.device.historyRevision);
    return result.data.device;
  }
  const version = async () => (await read('{ device(id: "sgr-03") { version } }')).data.device.version;
  const before = await version();
  assert.equal(before, 0);
  const initial = await load('DeviceDetail');
  const status = await load('DeviceStatus');
  assert.equal(status.historyRevision, initial.historyRevision);
  assert.equal('notifications' in status || 'events' in status, false);
  assert.deepEqual(status.latestCommand, initial.latestCommand);

  await db.query(`INSERT INTO device_events (device_id, event_id, occurred_at, type_id)
    VALUES ('sgr-03', gen_random_uuid(), '2025-01-01T10:00:00Z', 1)`);
  const changed = await load('DeviceStatus');
  assert.notEqual(changed.historyRevision, initial.historyRevision);
  const history = await load('DeviceHistory');
  assert.equal(history.historyRevision, changed.historyRevision);
  assert.equal(history.events.length, 2);
  assert.equal('latestCommand' in history, false);

  await db.query("UPDATE simulated_device_emails SET subject = 'Corrected'");
  const updated = await load('DeviceStatus');
  assert.notEqual(updated.historyRevision, changed.historyRevision);
  assert.equal(await version(), before);
  assert.equal((await load('DeviceHistory')).notifications[0].subject, 'Corrected');
});
