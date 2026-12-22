import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { eventsFixture } from '../events.fixture';

test('the inbox returns the latest 25 notifications across devices in deterministic order', async t => {
  const { recorder, notifications } = await eventsFixture(t);
  assert.deepEqual(await notifications.execute(), []);

  for (let minute = 0; minute < 13; minute++) {
    const occurredAt = new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString();
    for (const deviceId of ['sgr-02', 'sgr-01']) {
      await recorder.execute({ deviceId, eventId: randomUUID(), typeId: 3, occurredAt });
    }
  }

  const inbox = await notifications.execute();
  assert.equal(inbox.length, 25);
  assert.deepEqual(inbox.slice(0, 2).map(item => item.deviceId), ['sgr-01', 'sgr-02']);
  assert.equal(inbox[0].occurredAt, '2026-01-01T00:12:00.000Z');
  assert.equal(inbox[24].occurredAt, '2026-01-01T00:00:00.000Z');
  assert.equal(inbox[24].deviceId, 'sgr-01');
});
