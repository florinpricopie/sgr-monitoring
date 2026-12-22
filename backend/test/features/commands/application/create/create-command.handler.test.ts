import type { CreationResult } from '../../../../../src/features/commands/application/command.repository';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CreateCommandHandler } from '../../../../../src/features/commands/application/create/create-command.handler';

const deviceId = 'sgr-02';
const expiresAt = new Date('2026-01-15T12:00:10.000Z');

test('publication waits for the committed command returned by storage', async (t) => {
  const committed = Promise.withResolvers<CreationResult>();
  const publish = t.mock.fn();
  const creator = new CreateCommandHandler({ listPending: async () => [], create: () => committed.promise }, { publish });
  const request = { type: 'setMode', mode: 'maintenance', freezeReason: 'waitingForReturo' } as const;
  const pending = creator.execute({ deviceId, request });
  assert.equal(publish.mock.callCount(), 0);
  const command = { ...request, deviceId, commandId: 'persisted-id', expiresAt };
  committed.resolve({ kind: 'created', command });
  assert.deepEqual(await pending, { kind: 'created', command });
  assert.equal(publish.mock.callCount(), 1);
  assert.deepEqual(publish.mock.calls[0].arguments, [command]);
});

test('conflicts and unknown devices publish nothing', async (t) => {
  const publish = t.mock.fn();
  for (const outcome of [{ kind: 'conflict', commandId: 'existing-id' }, { kind: 'device-not-found' }] as const) {
    const creator = new CreateCommandHandler({ listPending: async () => [], create: async () => outcome }, { publish });
    assert.deepEqual(await creator.execute({ deviceId, request: { type: 'replaceBag' } }), outcome);
  }
  assert.equal(publish.mock.callCount(), 0);
});
