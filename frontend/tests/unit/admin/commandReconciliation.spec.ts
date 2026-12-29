import { expect, test } from 'vitest';
import { reconcileCommand } from '../../../src/features/admin/model/commandReconciliation';
import { createCommand } from '../../support/commands';

test.each(['pending', 'applied', 'expired'] as const)('preserves the tracked %s command', status => {
  const command = createCommand({ status });
  expect(reconcileCommand(command.commandId, command)).toEqual({ status, commandId: command.commandId });
});

test('only the tracked command can report its failure', () => {
  const command = createCommand({ status: 'failed', failureReason: 'offline' });
  const { commandId } = command;
  expect(reconcileCommand(commandId, command)).toEqual({ status: 'failed', commandId, reasonCode: null, reason: 'offline' });
  expect(reconcileCommand('other', command)).toEqual({ status: 'superseded' });
  expect(reconcileCommand(commandId, null)).toEqual({ status: 'unavailable' });
});
