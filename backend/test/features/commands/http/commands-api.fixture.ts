import type { TestContext } from 'node:test';
import type { CommandReader, CommandRepository } from '../../../../src/features/commands/application/command.repository';
import { startApi } from '../../../support/http';
import { CommandsController } from '../../../../src/features/commands/http/commands.controller';
import { CreateCommandHandler } from '../../../../src/features/commands/application/create/create-command.handler';
import { GetCommandStatusHandler } from '../../../../src/features/commands/application/get-status/get-command-status.handler';

interface CommandStore {
  create?: CommandRepository['create'];
  find?: CommandReader['find'];
}

export async function startCommandsApi(t: TestContext, store: CommandStore = {}) {
  const create = store.create ?? (async () => { throw Error('Unexpected create'); });
  const find = store.find ?? (async () => null);
  const request = await startApi(t, CommandsController,
    new CreateCommandHandler({ create, listPending: async () => [] }, { publish() {} }),
    new GetCommandStatusHandler({ find }),
  );
  const path = '/devices/sgr-02/commands';
  return {
    post: (body: unknown) => request(path, 'POST', body),
    get: (id: string) => request(path + '/' + id),
  };
}
