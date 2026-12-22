import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventsFixture } from '../events.fixture';
import { changes } from '../../../../support/persistence';

test('records one event and one simulated email while acknowledging duplicate deliveries', async (t) => {
  const { database, notifications, receive, acknowledgements } = await eventsFixture(t);
  const event = {
    eventId: 'c70a442b-1c9a-4905-b969-4415dea55e41',
    typeId: 3,
    occurredAt: '2026-01-15T12:00:00.000Z',
  };
  const topic = 'sgr/devices/sgr-03/events';
  const payload = Buffer.from(JSON.stringify(event));

  await Promise.all([receive(topic, payload), receive(topic, payload)]);

  const history = await database.query('SELECT event_id, type_id FROM device_events WHERE device_id = $1', ['sgr-03']);
  assert.deepEqual(history.rows, [{ event_id: event.eventId, type_id: event.typeId }]);
  const emails = await notifications.execute();
  assert.equal(emails.length, 1);
  assert.equal(emails[0].eventId, event.eventId);
  assert.equal(emails[0].recipient, 'sgr-03@example.test');
  assert.equal(emails[0].occurredAt, event.occurredAt);
  assert.equal(emails[0].language, 'ro');
  assert.equal(emails[0].subject, 'Suspiciune de manipulare la aparatul sgr-03');
  assert.match(emails[0].body, /Aparatul sgr-03 \(Punct demo Gheorgheni\)/);
  assert.equal(emails[0].translation?.language, 'en');
  assert.equal(emails[0].translation?.subject, 'Suspected tampering at device sgr-03');
  assert.deepEqual(await changes(database), ['sgr-03:detail']);
  const acknowledgement = ['sgr/devices/sgr-03/event-acks', JSON.stringify({ eventId: event.eventId })];
  assert.deepEqual(acknowledgements, [acknowledgement, acknowledgement]);
});

test('ordinary events and incidents without an owner update detail without generating emails', async t => {
  const { database, notifications, recorder: handler } = await eventsFixture(t);
  await database.query("UPDATE devices SET owner_email = NULL WHERE id = 'sgr-03'");
  for (const [deviceId, typeId] of [['sgr-01', 1], ['sgr-02', 2], ['sgr-03', 3]] as const) {
    const command = { deviceId, typeId, eventId: randomUUID(), occurredAt: new Date().toISOString() };
    assert.equal(await handler.execute(command), 'recorded');
    assert.equal(await handler.execute(command), 'duplicate');
  }
  assert.deepEqual(await notifications.execute(), []);
  assert.deepEqual(await changes(database), ['sgr-01:detail', 'sgr-02:detail', 'sgr-03:detail']);
});

test('a failed email rolls back the event and only the retry is acknowledged', async (t) => {
  const { database, receive, acknowledgements } = await eventsFixture(t);
  const event = { eventId: randomUUID(), typeId: 3, occurredAt: new Date().toISOString() };
  const send = (device: string, typeId = 3) => receive(`sgr/devices/${device}/events`, Buffer.from(JSON.stringify({ ...event, typeId })));
  await send('unknown');
  await send('sgr-03', 99);
  await database.query('ALTER TABLE simulated_device_emails ADD CONSTRAINT reject_email CHECK (false)');
  await assert.rejects(send('sgr-03'), { constraint: 'reject_email' });
  assert.equal((await database.query('SELECT * FROM device_events')).rowCount, 0);
  assert.equal(acknowledgements.length, 0);
  assert.equal((await changes(database)).length, 0);
  await database.query('ALTER TABLE simulated_device_emails DROP CONSTRAINT reject_email');
  await send('sgr-03');
  assert.equal(acknowledgements.length, 1);
  assert.equal((await database.query('SELECT * FROM simulated_device_emails')).rowCount, 1);
});
