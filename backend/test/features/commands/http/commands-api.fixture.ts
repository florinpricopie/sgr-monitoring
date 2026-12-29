import type { TestContext } from 'node:test';
import type { CommandRepository } from '../../../../src/features/commands/application/command.repository';
import { startApi } from '../../../support/http';
import { CommandsController } from '../../../../src/features/commands/http/commands.controller';
import { CreateCommandHandler } from '../../../../src/features/commands/application/create/create-command.handler';

export async function startCommandsApi(t: TestContext, { create }: Pick<CommandRepository, 'create'>) {
  const request = await startApi(t, CommandsController,
    new CreateCommandHandler({ create, listPending: async () => [] }, { publish() {} }),
  );
  return { post: (body: unknown) => request('/devices/sgr-02/commands', 'POST', body) };
}
