import type { FinalizeCommandHandler } from '../../../../src/features/commands/application/finalize/finalize-command.handler';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CommandResultsSubscriber } from '../../../../src/features/commands/mqtt/command-results.subscriber';
import { encode, subscribe } from '../../../support/mqtt';

const messageId = 'c70a442b-1c9a-4905-b969-4415dea55e41';

test('the command result subscriber forwards valid results with their MQTT receipt time', async (t) => {
  const mqtt = { subscribe: t.mock.fn(), publish: async () => {} };
  const finalizer = { execute: t.mock.fn(async () => {}) };
  const subscriber = new CommandResultsSubscriber(mqtt, finalizer as unknown as FinalizeCommandHandler);
  const ingest = subscribe(subscriber, mqtt, 'sgr/devices/+/command-results');
  const receivedAt = new Date('2026-01-15T10:00:00.000Z');
  const reason = 'No incident is active';
  const topic = 'sgr/devices/sgr-03/command-results';

  await ingest(topic, encode({ commandId: messageId, status: 'applied' }), receivedAt);
  await ingest(topic, encode({ commandId: messageId, status: 'failed', reason }), receivedAt);
  for (const reasonCode of ['UNKNOWN', 'constructor', null, 123, '']) {
    await ingest(topic, encode({ commandId: messageId, status: 'failed', reasonCode }), receivedAt);
  }
  await ingest(topic, encode({ commandId: messageId, status: 'applied', reasonCode: 'NO_OPEN_INCIDENT' }), receivedAt);
  await ingest(topic, encode({ commandId: messageId, status: 'failed', reason: ' ' }), receivedAt);
  await ingest(topic, encode({ commandId: 'invalid', status: 'applied' }), receivedAt);

  assert.deepEqual(finalizer.execute.mock.calls.map(({ arguments: args }) => args), [
    [{ result: { deviceId: 'sgr-03', commandId: messageId, status: 'applied', reason: null }, receivedAt }],
    [{ result: { deviceId: 'sgr-03', commandId: messageId, status: 'failed', reason }, receivedAt }],
  ]);
});
