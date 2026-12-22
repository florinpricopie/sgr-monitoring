import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { DatabaseService } from '../../src/infrastructure/database/database.service';
import { CommandRepository, CommandReader, CommandFinalizer } from '../../src/features/commands/application/command.repository';
import { startProtocol, commands, acknowledgments } from '../support/device-protocol';

test('command creation, status reads and results share one repository', async t => {
  const { app } = await startProtocol(t);
  const repository = app.get(CommandRepository);
  assert.strictEqual(app.get(CommandReader), repository);
  assert.strictEqual(app.get(CommandFinalizer), repository);
});

test('Freeze stays pending until the device confirms the mode over MQTT', { timeout: 15000 }, async (t) => {
  const { request, device, receive } = await startProtocol(t);
  const path = '/devices/sgr-02/commands';
  const freeze = { type: 'setMode', mode: 'maintenance', freezeReason: 'waitingForReturo' };
  const { commandId } = await request(path, 202, freeze);
  const command = await receive(commands);
  const statusPath = `${path}/${commandId}`;
  const pending = await request(statusPath, 200);
  assert.equal(pending.status, 'pending');
  assert.equal((await request('/devices/unknown', 404)).code, 'DEVICE_NOT_FOUND');
  const detail = () => request('/devices/sgr-02', 200);
  assert.equal((await request('/devices/sgr-01', 200)).latestCommand, null);
  assert.deepEqual((await detail()).latestCommand, pending);
  assert.deepEqual(command, { ...freeze, commandId, expiresAt: pending.expiresAt });
  assert.equal((await request(path, 409, freeze)).commandId, commandId);

  const readDevice = async () => (await request('/devices', 200)).find(({ id }: { id: string }) => id === 'sgr-02');
  assert.equal((await readDevice()).mode, 'active');
  await device.publishAsync('sgr/devices/sgr-02/command-results', JSON.stringify({ commandId, status: 'applied' }), { qos: 1 });
  await t.waitFor(async () => assert.equal((await request(statusPath, 200)).status, 'applied'), { timeout: 5000 });
  const confirmed = await readDevice();
  assert.ok(!('notifications' in confirmed || 'latestCommand' in confirmed || 'events' in confirmed));
  const snapshot = await detail();
  assert.ok(!('command' in snapshot));
  assert.equal(snapshot.latestCommand?.status, 'applied');
  assert.equal(snapshot.mode, freeze.mode);
  assert.deepEqual(snapshot.notifications, []);
  assert.deepEqual(snapshot.events, []);
  assert.equal(confirmed.mode, freeze.mode);
  assert.equal(confirmed.freezeReason, freeze.freezeReason);
});

test('a replayed tamper event gets another acknowledgment and creates one email', { timeout: 15000 }, async (t) => {
  const { request, device, receive } = await startProtocol(t);
  const event = { eventId: randomUUID(), typeId: 3, occurredAt: new Date().toISOString() };
  for (let delivery = 0; delivery < 2; delivery++) {
    await device.publishAsync('sgr/devices/sgr-03/events', JSON.stringify(event), { qos: 1 });
    assert.deepEqual(await receive(acknowledgments), { eventId: event.eventId });
    const emails = await request('/devices/notifications', 200);
    const source = await request('/devices/sgr-03', 200);
    assert.deepEqual(source.events, [event]);
    assert.deepEqual(source.notifications, emails);
    assert.equal(source.latestCommand, null);
    const other = await request('/devices/sgr-02', 200);
    assert.deepEqual(other.notifications, []);
    assert.deepEqual(other.events, []);
    assert.equal(emails.length, 1);
    assert.equal(emails[0].eventId, event.eventId);
    assert.equal(emails[0].recipient, 'sgr-03@example.test');
  }
});

test('command failures round-trip through MQTT, PostgreSQL and both HTTP views', { timeout: 20000 }, async t => {
  const { request, device, receive } = await startProtocol(t);
  const path = '/devices/sgr-02/commands';
  const reason = 'Aparatul nu are un incident deschis.';
  for (const failure of [{ reasonCode: 'NO_OPEN_INCIDENT' }, { reason }, { reason: 'Custom device message' }]) {
    const { commandId } = await request(path, 202, { type: 'resolveIncident' });
    assert.equal((await receive(commands)).commandId, commandId);
    await device.publishAsync('sgr/devices/sgr-02/command-results',
      JSON.stringify({ commandId, status: 'failed', ...failure }), { qos: 1 });
    const read = () => request(`${path}/${commandId}`, 200);
    await t.waitFor(async () => assert.equal((await read()).status, 'failed'), { timeout: 5000 });
    const status = await read();
    assert.equal(status.failureReason, failure.reason ?? reason);
    assert.equal(status.reasonCode, failure.reason === 'Custom device message' ? undefined : 'NO_OPEN_INCIDENT');
    assert.deepEqual((await request('/devices/sgr-02', 200)).latestCommand, status);
  }
});

test('owner language applies to future notifications independently of inbox translations', async t => {
  const { request, device, receive } = await startProtocol(t);
  const path = '/devices/sgr-03';
  const save = (language: string, status = 200, id = path) =>
    request(id + '/owner-language', status, { language }, 'PUT');
  const previous = { eventId: randomUUID(), typeId: 3, occurredAt: new Date().toISOString() };
  await device.publishAsync('sgr/devices/sgr-03/events', JSON.stringify(previous), { qos: 1 });
  assert.deepEqual(await receive(acknowledgments), { eventId: previous.eventId });
  const initial = await request(path, 200);
  assert.equal(initial.notifications[0].language, 'ro');
  assert.equal(initial.ownerLanguage, 'ro');
  assert.equal((await save('fr', 400)).code, 'INVALID_OWNER_LANGUAGE');
  assert.equal((await save('en', 404, '/devices/missing')).code, 'DEVICE_NOT_FOUND');
  assert.deepEqual(await save('en'), { ownerLanguage: 'en' });
  assert.equal((await request(path, 200)).ownerLanguage, 'en');
  assert.equal((await request('/devices/sgr-01', 200)).ownerLanguage, 'ro');
  const event = { eventId: randomUUID(), typeId: 3, occurredAt: new Date().toISOString() };
  const send = async () => {
    await device.publishAsync('sgr/devices/sgr-03/events', JSON.stringify(event), { qos: 1 });
    assert.deepEqual(await receive(acknowledgments), { eventId: event.eventId });
  };
  await send();
  const messages = (await request(path, 200)).notifications;
  const email = messages.find((item: { eventId: string }) => item.eventId === event.eventId);
  assert.equal(email.language, 'en');
  assert.equal(email.subject, 'Suspected tampering at device sgr-03');
  assert.match(email.body, /Device sgr-03 \(Punct demo Gheorgheni\)/);
  assert.equal(email.translation?.language, 'ro');
  assert.equal(email.translation?.subject, 'Suspiciune de manipulare la aparatul sgr-03');
  assert.deepEqual(messages.filter((item: unknown) => item !== email), initial.notifications);
  await save('ro');
  await send();
  assert.deepEqual((await request(path, 200)).notifications, messages);
  assert.deepEqual(await request('/devices/notifications', 200), messages);
});

test('the running backend expires a command without HTTP reads or further device traffic', async t => {
  const { app, request, receive } = await startProtocol(t);
  const database = app.get(DatabaseService);
  const { commandId } = await request('/devices/sgr-02/commands', 202, { type: 'replaceBag' });
  assert.equal((await receive(commands)).commandId, commandId);
  await t.waitFor(async () => {
    const { rows } = await database.query('SELECT status_id FROM device_commands WHERE id = $1', [commandId]);
    assert.equal(rows[0].status_id, 4);
  }, { timeout: 15000 });
  const { latestCommand } = await request('/devices/sgr-02', 200);
  assert.equal(latestCommand?.commandId, commandId);
  assert.equal(latestCommand?.status, 'expired');
});

test('fresh telemetry recovers a lost Freeze acknowledgment without rewriting expiry', async t => {
  const { app, request, device } = await startProtocol(t);
  const path = '/devices/sgr-01';
  const { commandId } = await request(path + '/commands', 202, {
    type: 'setMode', mode: 'maintenance', freezeReason: 'waitingForReturo',
  });
  const database = app.get(DatabaseService);
  await database.query(`
    UPDATE device_commands SET expires_at = now(), created_at = now() - interval '10 seconds' WHERE id = $1
  `, [commandId]);
  const detail = () => request(path, 200);
  await t.waitFor(async () => assert.equal((await detail()).latestCommand?.status, 'expired'), { timeout: 5000 });

  const modeState = { mode: 'maintenance', freezeReason: 'waitingForReturo', version: 1, commandId };
  await device.publishAsync('sgr/devices/sgr-01/command-results',
    JSON.stringify({ commandId, status: 'applied', modeState }), { qos: 1 });
  const reading = { readingId: randomUUID(), measuredAt: new Date().toISOString(), fillPercent: 45 };
  const publish = (body: unknown) => device.publishAsync('sgr/devices/sgr-01/telemetry', JSON.stringify(body), { qos: 1 });
  await publish(reading);
  await t.waitFor(async () => assert.equal((await detail()).latestReading?.readingId, reading.readingId));
  assert.equal((await detail()).mode, 'active');
  await publish({ ...reading, readingId: randomUUID(), modeState });
  await t.waitFor(async () => assert.equal((await detail()).version, 2));
  const recovered = await detail();
  assert.equal(recovered.mode, 'maintenance');
  assert.equal(recovered.freezeReason, 'waitingForReturo');
  assert.equal(recovered.lastModeCommandId, commandId);
  assert.equal(recovered.latestCommand?.status, 'expired');
  assert.equal((await request(path + '/commands/' + commandId, 200)).status, 'expired');
});
