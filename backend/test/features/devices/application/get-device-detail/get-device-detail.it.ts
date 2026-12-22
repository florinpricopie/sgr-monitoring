import assert from 'node:assert/strict';
import { test } from 'node:test';
import { devicesFixture } from '../devices.fixture';

test('detail reads one snapshot across a concurrent incident and limits both histories', async t => {
  const { snapshots, details, recordIncidents } = await devicesFixture(t);
  const deviceId = 'sgr-03';
  await snapshots.run(deviceId, async reader => {
    assert.equal((await reader.getSummary())?.id, deviceId);
    await recordIncidents(deviceId, 26);
    assert.deepEqual(await reader.getRecentEvents(), []);
    assert.deepEqual(await reader.getRecentNotifications(), []);
  });

  const detail = await details.execute({ deviceId });
  assert.ok(detail);
  assert.equal(detail.events.length, 25);
  assert.equal(detail.events[0].occurredAt, '2026-01-01T00:25:00.000Z');
  assert.deepEqual(detail.notifications.map(n => n.eventId), detail.events.map(e => e.eventId));
});

test('missing devices have no detail', async t => {
  const { details } = await devicesFixture(t);
  assert.equal(await details.execute({ deviceId: 'missing' }), null);
});
