import { adminQuery, catalogRequest } from './admin-queries';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client } from 'pg';
import { detail, devices } from './expected';
import { bootstrap, bootstrapResult, fullDetail, fullResult } from './detail-queries';
import { startSeededApi } from './reads.fixture';

test('GraphQL read benchmark', async t => {
  const request = await startSeededApi(t);
  const admin = (name: Parameters<typeof adminQuery>[0]) => {
    const body = adminQuery(name);
    t.diagnostic(`${name} request bytes=${Buffer.byteLength(JSON.stringify(body))}`);
    return () => request('/graphql', 'POST', body);
  };
  const readDetail = admin('DeviceDetail');
  const initial = await (await readDetail()).json();
  const historyRevision = initial.data.device.historyRevision;
  assert.ok(historyRevision);
  const nodes = devices.map(({ modeName, latestReading, ...device }) => {
    if (!latestReading) return { ...device, latestReading: null };
    const { readingId, ...reading } = latestReading;
    return { ...device, latestReading: reading };
  });
  const pageInfo = { hasNextPage: false, endCursor: Buffer.from('device:v1:sgr-03').toString('base64url') };
  const { id, locationName, mode, freezeReason, ownerLanguage, lastModeCommandId, events, notifications } = detail;
  const { fillPercent, incidentLocked } = detail.latestReading!;
  const { mode: commandMode, freezeReason: commandFreeze, ...latestCommand } = fullResult.data.device.latestCommand;
  const status = { id, locationName, mode, freezeReason, ownerLanguage, lastModeCommandId,
    historyRevision, latestReading: { fillPercent, incidentLocked }, latestCommand };
  const full = { ...status, events, notifications };
  t.diagnostic(`DeviceCatalog request bytes=${Buffer.byteLength(JSON.stringify(catalogRequest))}`);
  const history = { id: detail.id, historyRevision, events, notifications };
  for (const [path, expected, read] of [
    ['DeviceCatalog', { data: { devicesConnection: { nodes, pageInfo } } }, () => request('/graphql', 'POST', catalogRequest)],
    ['GraphQL Detail', fullResult, () => request('/graphql', 'POST', fullDetail)],
    ['DeviceDetail', { data: { device: full } }, readDetail],
    ['DeviceStatus', { data: { device: status } }, admin('DeviceStatus')],
    ['DeviceHistory', { data: { device: history } }, admin('DeviceHistory')],
    ['GraphQL Bootstrap', bootstrapResult, () => request('/graphql', 'POST', bootstrap)],
  ] as const) {
    // Count driver calls on separate requests so the spy does not affect timings.
    const query = t.mock.method(Client.prototype, 'query');
    for (let i = 0; i < 10; i++) {
      const response = await read();
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), expected);
    }
    const sql = query.mock.callCount() / 10;
    assert.equal(sql, 1, path);
    query.mock.restore();

    const times = [];
    let bytes = 0;
    for (let i = 0; i < 100; i++) {
      const start = performance.now();
      const response = await read();
      const body = await response.arrayBuffer();
      times.push(performance.now() - start);
      assert.equal(response.status, 200);
      if (i === 0) bytes = body.byteLength;
      assert.equal(body.byteLength, bytes);
    }
    times.sort((a, b) => a - b);
    const median = (times[49] + times[50]) / 2;
    t.diagnostic(`${path} bytes=${bytes} SQL/request=${sql} median=${median.toFixed(2)}ms p95=${times[94].toFixed(2)}ms`);
  }
});
