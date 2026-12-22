import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Logger } from '@nestjs/common';
import { CreateCommandHandler } from '../../../../../src/features/commands/application/create/create-command.handler';
import { MqttCommandPublisher } from '../../../../../src/features/commands/infrastructure/mqtt-command-publisher';
import type { MqttService } from '../../../../../src/infrastructure/mqtt/mqtt.service';
import { created, finalize } from '../../../../support/persistence';
import { commandsFixture } from '../commands.fixture';

test('recovery republishes only live pending commands after a failed publish', async (t) => {
  const { repository, recovery, published } = await commandsFixture(t);
  const publisher = new MqttCommandPublisher({ publish: async () => { throw new Error('offline'); } } as unknown as MqttService);
  const logged = t.mock.method(Logger.prototype, 'error', () => {});
  const creator = new CreateCommandHandler(repository, publisher);
  const command = created(await creator.execute({ deviceId: 'sgr-01', request: { type: 'replaceBag' } }));
  assert.equal(logged.mock.callCount(), 1);
  const other = created(await creator.execute({ deviceId: 'sgr-02', request: { type: 'replaceBag' } }));
  await finalize(repository, { ...other, status: 'applied', reason: null }, new Date());
  await recovery.execute();
  assert.deepEqual(published, [command]);
});
