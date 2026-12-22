import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ExpirePendingCommandsHandler } from '../../../../../src/features/commands/application/expire-pending/expire-pending-commands.handler';

test('an expiry failure does not prevent other devices from being processed', async () => {
  const seen: string[] = [];
  const handler = new ExpirePendingCommandsHandler({
    overdueDevices: async () => ['first', 'second'],
    tryExpire: async id => {
      seen.push(id);
      if (id === 'first') throw new Error('transaction failed');
    },
  });
  await assert.rejects(handler.execute(), AggregateError);
  assert.deepEqual(seen, ['first', 'second']);
});
