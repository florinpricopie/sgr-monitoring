import assert from 'node:assert/strict';
import { test } from 'node:test';
import { created, changes } from '../../../../support/persistence';
import { commandsFixture } from '../commands.fixture';

test('applying an unchanged mode only updates command detail', async t => {
  const { database, creator, finalizer } = await commandsFixture(t);
  const command = created(await creator.execute({ deviceId: 'sgr-01', request: { type: 'setMode', mode: 'active' } }));
  await finalizer.execute({ result: { ...command, status: 'applied', reason: null }, receivedAt: new Date() });
  assert.deepEqual(await changes(database), ['sgr-01:detail', 'sgr-01:detail']);
});
