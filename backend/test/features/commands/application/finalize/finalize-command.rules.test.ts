import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FinalizeCommandRules } from '../../../../../src/features/commands/application/finalize/finalize-command.rules';

test('only an applied mode command changes the device before the deadline', () => {
  const target = { status: 'pending', type: 'setMode', expiresAt: new Date(1000) } as const;
  const applied = { result: { deviceId: 'sgr-01', commandId: 'cmd', status: 'applied', reason: null }, receivedAt: new Date(999) } as const;
  assert.equal(FinalizeCommandRules.decide(target, applied), 'apply-mode');
  assert.equal(FinalizeCommandRules.decide({ ...target, type: 'replaceBag' }, applied), 'status-only');
  assert.equal(FinalizeCommandRules.decide(target, { ...applied, result: { ...applied.result, status: 'failed', reason: 'offline' } }), 'status-only');
  for (const status of ['failed', 'applied', 'expired'] as const) {
    assert.equal(FinalizeCommandRules.decide({ ...target, status }, applied), 'ignore');
  }
  for (const ms of [1000, 1001]) {
    assert.equal(FinalizeCommandRules.decide(target, { ...applied, receivedAt: new Date(ms) }), 'ignore');
  }
});
