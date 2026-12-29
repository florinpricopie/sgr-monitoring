import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { bootstrapDevices, bootstrapUrl } from '../src/bootstrap.js';
import { DeviceSimulator } from '../src/device-simulator.js';
import { EventQueue } from '../src/event-queue.js';

const url = 'http://backend:3000/graphql';
const id = 'sgr-01';
const paused = {
  mode: 'maintenance', freezeReason: 'waitingForReturo', modeVersion: 3, lastModeCommandId: randomUUID(),
};

test('standalone mode requires both backend settings to be absent', () => {
  const legacy = { BACKEND_DEVICES_URL: 'http://backend:3000/devices' };
  assert.equal(bootstrapUrl({}), undefined);
  assert.throws(() => bootstrapUrl(legacy), /BACKEND_DEVICES_URL.*BACKEND_GRAPHQL_URL/);
  assert.equal(bootstrapUrl({ ...legacy, BACKEND_GRAPHQL_URL: url }), url);
  for (const invalid of ['', '  ', '/graphql', 'mqtt://backend']) {
    assert.throws(() => bootstrapUrl({ BACKEND_GRAPHQL_URL: invalid }), /BACKEND_GRAPHQL_URL/);
  }
  const proxy = 'https://example.test/api/graphql';
  assert.equal(bootstrapUrl({ BACKEND_GRAPHQL_URL: proxy }), proxy);
});

test('bootstrap requests only missing device state and skips versioned SQLite rows including version zero', async t => {
  const store = new EventQueue(':memory:');
  t.after(() => store.close());
  new DeviceSimulator('saved', { initialFillPercent: 0 }, store);
  const request = t.mock.method(globalThis, 'fetch', async (endpoint, options) => {
    assert.equal(endpoint, url);
    assert.equal(options.method, 'POST');
    assert.equal(options.headers['Content-Type'], 'application/json');
    assert.ok(options.signal instanceof AbortSignal);
    const body = JSON.parse(options.body);
    assert.deepEqual(body.variables, { id });
    assert.match(body.query, /device\(id: \$id\) { id mode freezeReason modeVersion lastModeCommandId }/);
    return Response.json({ data: { device: { id, ...paused } } });
  });
  const profile = { id, initialFillPercent: 0 };
  await bootstrapDevices([profile], store, undefined);
  assert.equal(request.mock.callCount(), 0);
  await bootstrapDevices([{ id: 'saved' }, profile], store, url);
  assert.deepEqual(profile.bootstrap, paused);
  const device = new DeviceSimulator(id, profile, store);
  assert.equal(device.modeState.commandId, paused.lastModeCommandId);
  await bootstrapDevices([{ id }], store, url);
  assert.equal(request.mock.callCount(), 1);
});

test('bootstrap rejects transport failures, partial GraphQL data and inconsistent mode state', async t => {
  const store = new EventQueue(':memory:');
  t.after(() => store.close());
  const device = { id, ...paused };
  const request = t.mock.method(globalThis, 'fetch');
  for (const response of [
    new Response(null, { status: 503 }),
    new Response('invalid json'),
    Response.json({ errors: [{ message: 'failure' }], data: { device } }),
    Response.json({ data: { device: null } }),
    ...[{ id: 'other' }, { mode: 'invalid' }, { mode: 'active' }, { modeVersion: -1 },
      { modeVersion: 0 }, { lastModeCommandId: null }].map(change =>
      Response.json({ data: { device: { ...device, ...change } } })),
  ]) {
    request.mock.mockImplementationOnce(async () => response);
    const profile = { id };
    await assert.rejects(bootstrapDevices([profile], store, url));
    assert.equal(profile.bootstrap, undefined);
  }
  request.mock.mockImplementationOnce(async () => { throw new DOMException('timeout', 'TimeoutError'); });
  await assert.rejects(bootstrapDevices([{ id }], store, url), { name: 'TimeoutError' });
});
