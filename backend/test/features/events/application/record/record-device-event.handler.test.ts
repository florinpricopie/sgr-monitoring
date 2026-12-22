import type { TestContext } from 'node:test';
import type { EventInsertResult, EventRepository } from '../../../../../src/features/events/application/event.repository';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RecordDeviceEventHandler } from '../../../../../src/features/events/application/record/record-device-event.handler';

const event = { eventId: 'incident-1', typeId: 3, occurredAt: '2026-01-15T12:00:00.000Z' };
const command = { deviceId: 'sgr-03', ...event };
const target = {
  eventCode: 'suspectedTampering', ownerEmail: 'owner@example.test',
  ownerLanguage: 'en' as const, location: 'Gheorgheni',
};

function setup(t: TestContext, result: EventInsertResult) {
  const repository = {
    insertEvent: t.mock.fn(async () => result),
    insertNotification: t.mock.fn(async (_notification: Parameters<EventRepository["insertNotification"]>[0]) => {}),
  };
  const markDetailChanged = t.mock.fn();
  const handler = new RecordDeviceEventHandler({
    run(deviceId, work) {
      assert.equal(deviceId, command.deviceId);
      return work({ repository, markDetailChanged });
    },
  });
  return { handler, repository, markDetailChanged };
}

for (const kind of ['unknown', 'duplicate'] as const) {
  test(`${kind} events leave the inbox and detail unchanged`, async t => {
    const { handler, repository, markDetailChanged } = setup(t, { kind });
    assert.equal(await handler.execute(command), kind);
    assert.equal(repository.insertNotification.mock.callCount(), 0);
    assert.equal(markDetailChanged.mock.callCount(), 0);
  });
}

test('a new incident stores the original in the owner language and the alternate translation', async t => {
  const { handler, repository, markDetailChanged } = setup(t, { kind: 'inserted', target });
  assert.equal(await handler.execute(command), 'recorded');
  assert.deepEqual(repository.insertEvent.mock.calls[0].arguments, [event]);
  assert.equal(repository.insertNotification.mock.callCount(), 1);
  const [email] = repository.insertNotification.mock.calls[0].arguments;
  assert.equal(email.recipient, target.ownerEmail);
  assert.equal(email.eventId, event.eventId);
  assert.equal(email.occurredAt, event.occurredAt);
  assert.equal(email.language, 'en');
  assert.match(email.subject, /sgr-03/);
  assert.match(email.body, /Gheorgheni/);
  assert.equal(email.translation?.language, 'ro');
  assert.equal(markDetailChanged.mock.callCount(), 1);
});

test('an incident without an owner address still changes the detail', async t => {
  const { handler, repository, markDetailChanged } = setup(t, {
    kind: 'inserted', target: { ...target, ownerEmail: null },
  });
  assert.equal(await handler.execute(command), 'recorded');
  assert.equal(repository.insertNotification.mock.callCount(), 0);
  assert.equal(markDetailChanged.mock.callCount(), 1);
});

test('notification failures propagate to the transaction boundary', async t => {
  const { handler, repository, markDetailChanged } = setup(t, { kind: 'inserted', target });
  const failure = new Error('Could not store notification');
  repository.insertNotification.mock.mockImplementation(async () => { throw failure; });
  await assert.rejects(handler.execute(command), failure);
  assert.equal(markDetailChanged.mock.callCount(), 0);
});
