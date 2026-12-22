import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CreateCommandRules } from '../../../../../src/features/commands/application/create/create-command.rules';

test('a freeze reason is valid only when entering maintenance', () => {
  const freeze = { type: 'setMode', mode: 'maintenance', freezeReason: 'waitingForReturo' };
  assert.deepEqual(CreateCommandRules.parse(freeze), freeze);
  assert.equal(CreateCommandRules.parse({ ...freeze, mode: 'active' }), null);
  assert.equal(CreateCommandRules.parse({ ...freeze, freezeReason: 'unknown' }), null);
  assert.equal(CreateCommandRules.parse({ type: 'replaceBag', freezeReason: freeze.freezeReason }), null);
});

test('simple commands discard client-supplied identity and expiration', () => {
  for (const type of ['replaceBag', 'resolveIncident', 'simulateDoorOpen']) {
    assert.deepEqual(CreateCommandRules.parse({ type, commandId: 'client', expiresAt: 0 }), { type });
  }
});
