import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CommandsModule } from '../../../src/features/commands/commands.module';

type Dependencies = ConstructorParameters<typeof CommandsModule>;

test('recovery waits until MQTT subscriptions are ready', async (t) => {
  const ready = Promise.withResolvers<void>();
  const republishPending = t.mock.fn();
  const start = t.mock.fn();
  const startup = new CommandsModule(
    { start: () => ready.promise } as Dependencies[0],
    { execute: republishPending } as unknown as Dependencies[1],
    { start } as unknown as Dependencies[2],
  ).onApplicationBootstrap();
  assert.equal(start.mock.callCount(), 0);
  assert.equal(republishPending.mock.callCount(), 0);
  ready.resolve();
  await startup;
  assert.equal(start.mock.callCount(), 1);
  assert.equal(republishPending.mock.callCount(), 1);
});
