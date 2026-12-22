import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { reconcileMode } from '../../../src/shared/application/device-mode/device-mode-reconciliation.rules';

const commandId = randomUUID();
const state = { version: 3, commandId, mode: 'maintenance', freezeReason: 'waitingForReturo' } as const;

test('compare device versions independently of reading timestamps', () => {
  assert.equal(reconcileMode(null, state), 'advance');
  assert.equal(reconcileMode(state, { ...state }), 'duplicate');
  assert.equal(reconcileMode(state, { ...state, version: 2 }), 'stale');
  for (const change of [{ freezeReason: null }, { commandId: randomUUID() }, { version: 4 }]) {
    assert.equal(reconcileMode(state, { ...state, ...change }), 'conflict');
  }
  assert.equal(reconcileMode(state, { ...state, commandId: randomUUID(), version: 4 }), 'advance');
});
