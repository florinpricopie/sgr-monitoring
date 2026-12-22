import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ExpireCommandRules } from '../../../src/shared/application/expire/expire-command.rules';

test('expiry defers to in-flight results only once the deadline is reached', () => {
  const decide = (remainingMs: number, resultInFlight: boolean) => ExpireCommandRules.decide({ remainingMs, resultInFlight });
  assert.equal(decide(0.5, true), 'keep');
  assert.equal(decide(0, true), 'wait');
  assert.equal(decide(0, false), 'expire');
  assert.equal(decide(-1, false), 'expire');
});
