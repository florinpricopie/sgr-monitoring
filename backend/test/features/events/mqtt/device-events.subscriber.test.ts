import type { RecordDeviceEventHandler } from '../../../../src/features/events/application/record/record-device-event.handler';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DeviceEventsSubscriber } from '../../../../src/features/events/mqtt/device-events.subscriber';
import { encode, subscribe } from '../../../support/mqtt';

const messageId = 'c70a442b-1c9a-4905-b969-4415dea55e41';
const incident = {
  eventId: messageId.toUpperCase(),
  typeId: 7,
  occurredAt: '2026-01-15T10:00:00.123Z',
};

test('event ingestion acknowledges a known event after persistence without waiting for MQTT delivery', async (t) => {
  const write = Promise.withResolvers<'recorded'>();
  const delivery = Promise.withResolvers<void>();
  t.after(() => delivery.resolve());
  const mqtt = { subscribe: t.mock.fn(), publish: t.mock.fn((_topic: string, _payload: string) => delivery.promise) };
  const recorder = { execute: t.mock.fn(() => write.promise) };
  const subscriber = new DeviceEventsSubscriber(mqtt, recorder as unknown as RecordDeviceEventHandler);
  const ingest = subscribe(subscriber, mqtt, 'sgr/devices/+/events');

  const handling = ingest('sgr/devices/sgr-03/events', encode(incident));
  assert.equal(mqtt.publish.mock.callCount(), 0);
  write.resolve('recorded');
  await handling;

  assert.deepEqual(recorder.execute.mock.calls.map(({ arguments: args }) => args), [
    [{ deviceId: 'sgr-03', ...incident, eventId: messageId }],
  ]);
  assert.equal(mqtt.publish.mock.callCount(), 1);
  const [topic, payload] = mqtt.publish.mock.calls[0].arguments;
  assert.equal(topic, 'sgr/devices/sgr-03/event-acks');
  assert.deepEqual(JSON.parse(payload), { eventId: messageId });
});

test('event ingestion skips invalid events and leaves unknown or failed writes unacknowledged', async (t) => {
  const mqtt = { subscribe: t.mock.fn(), publish: t.mock.fn(async () => {}) };
  const recorder = { execute: t.mock.fn(async () => 'unknown') };
  const subscriber = new DeviceEventsSubscriber(mqtt, recorder as unknown as RecordDeviceEventHandler);
  const ingest = subscribe(subscriber, mqtt, 'sgr/devices/+/events');
  const topic = 'sgr/devices/sgr-03/events';

  await ingest(topic, encode({ ...incident, occurredAt: '2026-02-30T10:00:00.123Z' }));
  await ingest('sgr/devices/sgr-03/telemetry', encode(incident));
  assert.equal(recorder.execute.mock.callCount(), 0);

  await ingest(topic, encode(incident));
  assert.equal(recorder.execute.mock.callCount(), 1);

  const error = new Error('Database unavailable');
  recorder.execute.mock.mockImplementation(async () => { throw error; });
  await assert.rejects(ingest(topic, encode(incident)), error);
  assert.equal(mqtt.publish.mock.callCount(), 0);
});
