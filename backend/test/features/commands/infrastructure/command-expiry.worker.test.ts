import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CommandExpiryWorker } from '../../../../src/features/commands/infrastructure/command-expiry.worker';

test('the worker runs one pass at a time and drains active work on shutdown', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const pending = Promise.withResolvers<void>();
  const execute = t.mock.fn(async () => {});
  const worker = new CommandExpiryWorker({ execute } as unknown as ConstructorParameters<typeof CommandExpiryWorker>[0]);
  worker.start();
  await Promise.resolve();
  execute.mock.mockImplementation(() => pending.promise);
  t.mock.timers.tick(500);
  t.mock.timers.tick(2000);
  assert.equal(execute.mock.callCount(), 2);
  let stopped = false;
  const shutdown = worker.beforeApplicationShutdown().then(() => { stopped = true; });
  await Promise.resolve();
  assert.equal(stopped, false);
  pending.resolve();
  await shutdown;
  t.mock.timers.tick(2000);
  assert.equal(execute.mock.callCount(), 2);
});
