import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client } from 'pg';
import { graphqlFixture } from './reads.fixture';

import { commands, detail } from './expected';
import { commandFields, mailFields } from './detail-queries';

test('catalog and individual lookup share a fragment in one operation', async t => {
  const { read } = await graphqlFixture(t);
  const result = await read(`
    query Compare($id: ID!) {
      devicesConnection(first: 100) { nodes { ...Snapshot } }
      device(id: $id) { ...Snapshot }
    }
    fragment Snapshot on Device { id mode latestCommand { status } events { eventId } }
  `, { id: detail.id });
  assert.equal(result.errors, undefined);
  assert.equal(result.data.devicesConnection.nodes.length, 3);
  assert.equal(result.data.device.id, detail.id);
  assert.deepEqual(result.data.device, result.data.devicesConnection.nodes[2]);
});

test('one Device fragment reads identical relations for one machine and catalogs of 3 and 100', async t => {
  const { db, read } = await graphqlFixture(t);
  const fields = `fragment Snapshot on Device {
    __typename id ownerLanguage modeVersion lastModeCommandId historyRevision
    latestCommand { ${commandFields} }
    events { eventId typeId occurredAt }
    notifications { ${mailFields} }
  }`;
  const single = await read(`{ device(id: "sgr-03") { ...Snapshot } } ${fields}`);
  const query = `{ devicesConnection(first: 100) { nodes { ...Snapshot } } } ${fields}`;
  const sql = t.mock.method(Client.prototype, 'query');
  for (const count of [3, 100]) {
    if (count === 100) {
      await db.query(`INSERT INTO devices (id, location_name, latitude, longitude, mode_id)
        SELECT 'test-' || n, 'Test', 46, 23, 1 FROM generate_series(1, 97) n;
        WITH incidents AS (
          INSERT INTO device_events (device_id, event_id, occurred_at, type_id)
          SELECT id, gen_random_uuid(), now(), 3 FROM devices WHERE id LIKE 'test-%'
          RETURNING device_id, event_id, occurred_at
        )
        INSERT INTO simulated_device_emails (device_id, event_id, occurred_at, recipient, subject, body)
        SELECT device_id, event_id, occurred_at, 'owner@example.test', device_id, 'Door' FROM incidents`);
    }
    sql.mock.resetCalls();
    const result = await read(query);
    assert.equal(result.errors, undefined);
    assert.equal(sql.mock.callCount(), 1);
    const { nodes } = result.data.devicesConnection;
    assert.equal(nodes.length, count);
    assert.equal(nodes[0].__typename, 'Device');
    assert.equal(nodes[0].latestCommand, null);
    assert.deepEqual(nodes[0].events, []);
    assert.deepEqual(nodes[0].notifications, []);
    assert.deepEqual(nodes[2], single.data.device);
    for (const device of nodes.slice(3)) {
      assert.equal(device.notifications.length, 1);
      assert.equal(device.notifications[0].subject, device.id);
      assert.equal(device.notifications[0].eventId, device.events[0].eventId);
    }
  }
  await db.query("DELETE FROM device_commands WHERE status_id IN (1, 4)");
  const failed = await read(query);
  assert.deepEqual(failed.data.devicesConnection.nodes[2].latestCommand, commands[2]);
});

test('catalog skips unselected relations and batches merged aliases once', async t => {
  const { read } = await graphqlFixture(t);
  const sql = t.mock.method(Client.prototype, 'query');
  const query = `query($load: Boolean!, $loadSkip: Boolean!) {
    devicesConnection(first: 3) { nodes { id ...History @include(if: $load) } }
    devicesConnection(first: 3) { nodes { ... on Device { also: events @skip(if: $loadSkip) { typeId } } } }
  }
  fragment History on Device { history: events { typeId } }`;
  const variables = (load: boolean) => ({ load, loadSkip: !load });
  const slim = await read(query, variables(false));
  assert.deepEqual(slim.data.devicesConnection.nodes, [{ id: 'sgr-01' }, { id: 'sgr-02' }, { id: 'sgr-03' }]);
  assert.equal(sql.mock.callCount(), 1);
  assert.doesNotMatch(String(sql.mock.calls[0].arguments[0]), /device_commands|device_events|simulated_device_emails|owner_language/);
  sql.mock.resetCalls();
  const expanded = await read(query, variables(true));
  assert.deepEqual(expanded.data.devicesConnection.nodes[2], { id: 'sgr-03', also: [{ typeId: 3 }], history: [{ typeId: 3 }] });
  assert.equal(sql.mock.callCount(), 1);
  const statement = String(sql.mock.calls[0].arguments[0]);
  assert.equal(statement.match(/FROM device_events/g)?.length, 1);
  assert.doesNotMatch(statement, /device_commands|simulated_device_emails/);
});

test('paginated histories cover 203 devices in order with one SQL read per page', async t => {
  const { db, read } = await graphqlFixture(t);
  await db.query(`INSERT INTO devices (id, location_name, latitude, longitude, mode_id)
    SELECT 'test-' || n, 'Test', 46, 23, 1 FROM generate_series(1, 200) n`);
  const catalog = await db.query('SELECT id FROM devices ORDER BY id');
  assert.equal(catalog.rows.length, 203);
  const sql = t.mock.method(Client.prototype, 'query');
  const query = `query($after: String) {
    devicesConnection(first: 100, after: $after) {
      nodes { id notifications { ${mailFields} } }
      pageInfo { endCursor hasNextPage }
    }
  }`;
  const ids = [];
  let after = null;
  for (const size of [100, 100, 3]) {
    sql.mock.resetCalls();
    const { data: { devicesConnection: page } } = await read(query, { after });
    assert.equal(sql.mock.callCount(), 1);
    assert.equal(page.nodes.length, size);
    for (const node of page.nodes) ids.push({ id: node.id });
    assert.equal(page.pageInfo.hasNextPage, size === 100);
    after = page.pageInfo.endCursor;
  }
  assert.deepEqual(ids, catalog.rows);
});

test('connection pages use one ordered SQL read and share projections across nodes and edges', async t => {
  const { db, read } = await graphqlFixture(t);
  const sql = t.mock.method(Client.prototype, 'query');
  const query = `query Page($after: String, $mail: Boolean!) {
    page: devicesConnection(first: 2, after: $after) {
      ...Items
      pageInfo { startCursor endCursor hasNextPage }
    }
  }
  fragment Items on DeviceConnection {
    items: nodes { id ownerLanguage events { eventId } }
    edges { cursor node { id latestCommand { status } notifications @include(if: $mail) { translation { language } } } }
  }`;
  async function page(after: string | null, mail: boolean) {
    sql.mock.resetCalls();
    const result = await read(query, { after, mail });
    assert.equal(result.errors, undefined);
    assert.equal(sql.mock.callCount(), 1);
    const statement = String(sql.mock.calls[0].arguments[0]);
    assert.match(statement, /ORDER BY d\.id LIMIT/);
    if (!mail) assert.doesNotMatch(statement, /simulated_device_emails/);
    return result.data.page;
  }
  const first = await page(null, false);
  assert.deepEqual(first.items.map((row: { id: string }) => row.id), ['sgr-01', 'sgr-02']);
  assert.deepEqual(first.pageInfo, {
    startCursor: first.edges[0].cursor, endCursor: first.edges[1].cursor, hasNextPage: true,
  });
  assert.notEqual(first.pageInfo.endCursor, 'sgr-02');
  await db.query("INSERT INTO devices (id, location_name, latitude, longitude, mode_id) VALUES ('sgr-00', 'Test', 46, 23, 1)");
  const last = await page(first.pageInfo.endCursor, true);
  assert.deepEqual(sql.mock.calls[0].arguments[1], ['sgr-02', 3]);
  assert.deepEqual(last.items, [{
    id: detail.id, ownerLanguage: detail.ownerLanguage, events: [{ eventId: detail.events[0].eventId }],
  }]);
  assert.deepEqual(last.edges[0].node, {
    id: detail.id, latestCommand: { status: 'pending' }, notifications: [{ translation: { language: 'en' } }],
  });
  assert.deepEqual(last.pageInfo, {
    startCursor: last.edges[0].cursor, endCursor: last.edges[0].cursor, hasNextPage: false,
  });
  assert.deepEqual(await page(last.pageInfo.endCursor, false), {
    items: [], edges: [], pageInfo: { startCursor: null, endCursor: null, hasNextPage: false },
  });
});
