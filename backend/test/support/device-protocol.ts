import { commandFields, fullDetail, mailFields } from '../baseline/detail-queries';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { after, before } from 'node:test';
import { promisify } from 'node:util';
import { NestFactory } from '@nestjs/core';
import mqtt from 'mqtt';
import { AppModule } from '../../src/app.module';
import { startPostgresFixture } from './postgres-fixture';

const exec = promisify(execFile);
const commands = 'sgr/devices/sgr-02/commands';
const acknowledgments = 'sgr/devices/sgr-03/event-acks';

let postgres: Awaited<ReturnType<typeof startPostgresFixture>>;
before(async () => {
  postgres = await startPostgresFixture();
});
after(() => postgres?.stop());

async function startProtocol(t: TestContext) {
  const resources = new AsyncDisposableStack();
  t.after(() => resources.disposeAsync());
  const messages = new Map<string, string[]>([[commands, []], [acknowledgments, []]]);
  delete process.env.DEVICE_CHANGES_QUEUE_URL;
  process.env.DATABASE_URL = await postgres.createDatabaseUrl();

  // The backend uses a persistent MQTT session with a fixed client ID.
  const name = `sgr-test-mosquitto-${randomUUID()}`;
  const config = resolve(__dirname, '../../../../mosquitto/mosquitto.conf');
  await exec('docker', [
    'run', '--detach', '--rm', '--name', name, '--publish', '127.0.0.1::1883',
    '--volume', `${config}:/mosquitto/config/mosquitto.conf:ro`, 'eclipse-mosquitto:2.1-alpine',
  ]);
  resources.defer(async () => { await exec('docker', ['rm', '--force', name]); });
  const { stdout } = await exec('docker', ['port', name, '1883/tcp']);
  process.env.MQTT_URL = `mqtt://${stdout.trim()}`;

  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  resources.defer(() => app.close());
  await app.listen(0, '127.0.0.1');
  const baseUrl = await app.getUrl();

  const device = await mqtt.connectAsync(process.env.MQTT_URL, { reconnectPeriod: 0, connectTimeout: 5000 });
  resources.defer(() => device.endAsync(true));
  device.on('message', (topic, payload) => messages.get(topic)!.push(payload.toString()));
  const granted = await device.subscribeAsync([commands, acknowledgments], { qos: 1 });
  assert.deepEqual(granted.map(({ qos }) => qos), [1, 1]);
  async function request(path: string, status: number, body?: unknown, method = 'POST') {
    const response = await fetch(baseUrl + path, {
      signal: AbortSignal.timeout(3000),
      ...(body !== undefined && { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    assert.equal(response.status, status);
    return response.json();
  }

  async function receive(topic: string) {
    const queue = messages.get(topic)!;
    await t.waitFor(() => assert.ok(queue.length, `Waiting for ${topic}`), { timeout: 5000 });
    return JSON.parse(queue.shift()!);
  }

  async function graphql(query: string, variables = {}) {
    const result = await request('/graphql', 200, { query, variables });
    assert.equal(result.errors, undefined);
    return result.data;
  }

  const readDetail = async (id: string) => (await graphql(fullDetail.query, { id })).device;
  const readInbox = async () => (await graphql(`{ notifications { ${mailFields} } }`)).notifications;
  const readStatus = async (deviceId: string, id: string) => (await graphql(
    `query Status($device: ID!, $id: ID!) { command(deviceId: $device, commandId: $id) { ${commandFields} } }`,
    { device: deviceId, id },
  )).command;

  return { app, request, device, receive, graphql, readDetail, readInbox, readStatus };
}

export { startProtocol, commands, acknowledgments };
