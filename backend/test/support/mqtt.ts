import type { MqttClient } from '../../src/shared/mqtt-client';
import type { Mock } from 'node:test';
import assert from 'node:assert/strict';

function encode(message: unknown) {
  return Buffer.from(JSON.stringify(message));
}

function subscribe(subscriber: { onModuleInit(): void }, mqtt: { subscribe: Mock<MqttClient['subscribe']> }, filter: string) {
  subscriber.onModuleInit();
  assert.equal(mqtt.subscribe.mock.callCount(), 1);
  const [registeredFilter, handleMessage] = mqtt.subscribe.mock.calls[0].arguments;
  assert.equal(registeredFilter, filter);
  return (topic: string, payload: Buffer, receivedAt = new Date()) => handleMessage(topic, payload, receivedAt);
}

export { encode, subscribe };
