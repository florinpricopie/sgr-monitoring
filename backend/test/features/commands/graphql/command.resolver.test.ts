import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GetCommandStatusHandler } from '../../../../src/features/commands/application/get-status/get-command-status.handler';
import { CommandResolver } from '../../../../src/features/commands/graphql/command.resolver';

test('invalid command lookups fail before storage and valid IDs are scoped to their device', async t => {
  const find = t.mock.fn(async () => null);
  const resolver = new CommandResolver(new GetCommandStatusHandler({ find }));
  const commandId = 'c70a442b-1c9a-4905-b969-4415dea55e41';
  const missing = { code: 'COMMAND_NOT_FOUND' };
  await assert.rejects(resolver.command({ deviceId: 'sgr-02', commandId: 'invalid' }), missing);
  await assert.rejects(resolver.command({ deviceId: 'bad\0id', commandId }), missing);
  assert.equal(find.mock.callCount(), 0);
  await assert.rejects(resolver.command({ deviceId: 'sgr-02', commandId }), missing);
  assert.deepEqual(find.mock.calls[0].arguments, ['sgr-02', commandId]);
});
