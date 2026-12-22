import type { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createDeviceChangePublisher, SqsDeviceChangePublisher,
} from '../../../src/infrastructure/sqs/sqs-device-change-publisher';

test('an unconfigured backend disables SQS', (t) => {
  t.mock.property(process, 'env', {});
  assert.equal(createDeviceChangePublisher(), null);
});

test('the adapter preserves the outbox ID and reports SQS failure to the relay', async (t) => {
  const client = { send: t.mock.fn(async (_command: SendMessageCommand, _options: { abortSignal: AbortSignal }) => { throw new Error('queue unavailable'); }) };
  const queueUrl = 'http://floci:4566/000000000000/changes';
  const publisher = new SqsDeviceChangePublisher(queueUrl, client as unknown as SQSClient);
  const change = { type: 'device.changed' as const, id: '60c20507-0ab9-4923-a88f-15ae3be90bc7', deviceId: 'sgr-01' };
  await assert.rejects(publisher.publish(change), /queue unavailable/);
  assert.equal(client.send.mock.callCount(), 1);
  const [command, options] = client.send.mock.calls[0].arguments;
  assert.equal(command.input.QueueUrl, queueUrl);
  assert.deepEqual(JSON.parse(command.input.MessageBody!), change);
  assert.ok(options.abortSignal instanceof AbortSignal);
});
