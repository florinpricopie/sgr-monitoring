import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client } from 'pg';
import { commands, detail, notifications } from './expected';
import { bootstrap, bootstrapResult, commandFields, fullDetail, fullResult, mailFields } from './detail-queries';
import { graphqlFixture } from './reads.fixture';

const statusQuery = `query Status($device: ID!, $id: ID!) {
  command(deviceId: $device, commandId: $id) { ${commandFields} }
}`;

test('detail, inbox and all command outcomes match the REST fixtures', async t => {
  const { read, db } = await graphqlFixture(t);
  assert.deepEqual(await read(fullDetail.query, fullDetail.variables), fullResult);
  assert.deepEqual(await read(`{ notifications { ${mailFields} } }`), { data: { notifications } });
  const empty = `{ device(id: "sgr-01") {
    latestReading { readingId } latest: latestCommand { status } events { eventId } notifications { subject }
  } }`;
  assert.deepEqual(await read(empty), {
    data: { device: { latestReading: null, latest: null, events: [], notifications: [] } },
  });
  for (const command of commands) {
    const result = await read(statusQuery, { device: detail.id, id: command.commandId });
    assert.deepEqual(result, { data: { command: { reasonCode: null, ...command } } });
  }
  await db.query("UPDATE device_commands SET failure_reason = 'Legacy failure' WHERE status_id = 3");
  assert.deepEqual(await read(statusQuery, { device: detail.id, id: commands[2].commandId }), {
    data: { command: { ...commands[2], failureReason: 'Legacy failure', reasonCode: null } },
  });
});

test('missing, malformed and cross-device IDs expose only stable not-found codes', async t => {
  const { read } = await graphqlFixture(t);
  for (const id of ['absent', 'invalid\0']) {
    assert.deepEqual(await read(bootstrap.query, { id }), {
      data: { device: null },
      errors: [{ message: 'Device not found', path: ['device'], extensions: { code: 'DEVICE_NOT_FOUND' } }],
    });
  }
  for (const variables of [
    { device: 'sgr-02', id: commands[0].commandId },
    { device: detail.id, id: '20000000-0000-4000-8000-000000000009' },
    { device: detail.id, id: 'invalid' },
  ]) {
    assert.deepEqual(await read(statusQuery, variables), {
      data: { command: null },
      errors: [{ message: 'Command not found', path: ['command'], extensions: { code: 'COMMAND_NOT_FOUND' } }],
    });
  }
});

test('device and connection omit unused columns and only read telemetry on demand', async t => {
  const { db, read } = await graphqlFixture(t);
  const sql = t.mock.method(Client.prototype, 'query');
  async function projection(query: string) {
    sql.mock.resetCalls();
    const result = await read(query);
    assert.equal(result.errors, undefined);
    assert.equal(sql.mock.callCount(), 1);
    const [statement, params] = sql.mock.calls[0].arguments;
    assert.ok(Array.isArray(params));
    const plan = await db.query('EXPLAIN (FORMAT JSON) ' + String(statement), params);
    return { statement: String(statement), plan: JSON.stringify(plan.rows), data: result.data };
  }
  for (const query of [
    '{ device(id: "sgr-03") { id } }',
    '{ devicesConnection(first: 1) { nodes { id } } }',
    '{ devicesConnection(first: 1) { pageInfo { endCursor hasNextPage } } }',
  ]) {
    const { statement, plan } = await projection(query);
    assert.match(statement, /SELECT d\.id\s+FROM devices d/);
    assert.doesNotMatch(plan, /telemetry_readings|device_modes|device_events|simulated_device_emails|device_commands/);
  }
  const metadata = await projection('{ device(id: "sgr-03") { ownerLanguage } }');
  assert.deepEqual(metadata.data.device, { ownerLanguage: detail.ownerLanguage });
  assert.doesNotMatch(metadata.statement, /mode_version|last_mode_command_id|location_name|device_modes|telemetry_readings/);
  const telemetry = await projection(`{
    devicesConnection(first: 2) {
      nodes { latestReading { measuredAt } }
      edges { node { last: latestReading { fillPercent } } }
    }
  }`);
  assert.match(telemetry.plan, /telemetry_readings/);
  assert.equal(telemetry.statement.match(/FROM telemetry_readings/g)?.length, 1);
  assert.deepEqual(telemetry.data.devicesConnection, {
    nodes: [{ latestReading: null }, { latestReading: { measuredAt: '2026-01-01T10:00:00.000Z' } }],
    edges: [{ node: { last: null } }, { node: { last: { fillPercent: 100 } } }],
  });
});

test('selection controls SQL reads across aliases, merged fields, fragments and directives', async t => {
  const { read } = await graphqlFixture(t);
  const sql = t.mock.method(Client.prototype, 'query');
  function statement() {
    assert.equal(sql.mock.callCount(), 1);
    const [query, params] = sql.mock.calls[0].arguments;
    assert.match(String(query), /WHERE d\.id = \$1/);
    assert.deepEqual(params, [detail.id]);
    sql.mock.resetCalls();
    return String(query);
  }
  assert.deepEqual(await read(bootstrap.query, bootstrap.variables), bootstrapResult);
  assert.doesNotMatch(statement(), /device_commands|device_events|simulated_device_emails|telemetry_readings|owner_language/);
  const query = `query History($load: Boolean!) {
    device(id: "sgr-03") { id ...History @include(if: $load) }
    device(id: "sgr-03") { ... on Device { last: latestCommand @skip(if: $load) { status } } }
  }
  fragment History on Device { history: events { typeId } notifications { translation { language } } }`;
  assert.deepEqual(await read(query, { load: false }), {
    data: { device: { id: detail.id, last: { status: 'pending' } } },
  });
  const status = statement();
  assert.match(status, /device_commands/);
  assert.doesNotMatch(status, /device_events|simulated_device_emails/);
  assert.deepEqual(await read(query, { load: true }), {
    data: { device: { id: detail.id, history: [{ typeId: 3 }], notifications: [{ translation: { language: 'en' } }] } },
  });
  const history = statement();
  assert.doesNotMatch(history, /device_commands/);
  assert.match(history, /device_events/);
  assert.match(history, /simulated_device_emails/);
  assert.deepEqual(await read(fullDetail.query, fullDetail.variables), fullResult);
  statement();
});
