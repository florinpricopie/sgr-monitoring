import assert from 'node:assert/strict';
import { test } from 'node:test';
import { devicesFixture } from '../devices.fixture';

test('detail returns empty histories and then limits both histories', async t => {
  const { details, recordIncidents } = await devicesFixture(t);
  const deviceId = 'sgr-03';
  const history = { events: true, notifications: true };
  const initial = await details.execute({ deviceId }, history);
  assert.deepEqual(initial?.events, []);
  assert.deepEqual(initial?.notifications, []);
  await recordIncidents(deviceId, 26);

  const detail = await details.execute({ deviceId }, history);
  assert.ok(detail?.events && detail.notifications);
  assert.equal(detail.events.length, 25);
  assert.equal(detail.events[0].occurredAt, '2026-01-01T00:25:00.000Z');
  assert.deepEqual(detail.notifications.map(n => n.eventId), detail.events.map(e => e.eventId));
});

test('missing devices have no detail', async t => {
  const { details } = await devicesFixture(t);
  assert.equal(await details.execute({ deviceId: 'missing' }, {}), null);
});
