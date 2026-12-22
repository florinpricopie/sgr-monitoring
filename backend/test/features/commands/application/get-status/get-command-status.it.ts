import assert from 'node:assert/strict';
import { test } from 'node:test';
import { created } from '../../../../support/persistence';
import { commandsFixture } from '../commands.fixture';

test('a command is visible only under the device that received it', async t => {
  const { creator, status } = await commandsFixture(t);
  const deviceId = 'sgr-02';
  const { commandId, expiresAt } = created(await creator.execute({ deviceId, request: { type: 'replaceBag' } }));

  assert.equal(await status.execute({ deviceId: 'sgr-01', commandId }), null);
  assert.deepEqual(await status.execute({ deviceId, commandId }), {
    commandId, type: 'replaceBag', status: 'pending', mode: null, freezeReason: null,
    expiresAt: expiresAt.toISOString(), failureReason: null,
  });
});
