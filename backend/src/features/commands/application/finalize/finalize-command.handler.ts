import type { CommandFinalizer } from '../command.repository';
import type { FinalizeCommand } from './finalize-command.command';
import { FinalizeCommandRules } from './finalize-command.rules';

export class FinalizeCommandHandler {
  constructor(private readonly finalizer: CommandFinalizer) {}

  execute(command: FinalizeCommand): Promise<void> {
    const { result, receivedAt } = command;
    return this.finalizer.withCommand(result.deviceId, result.commandId, async (target, complete) => {
      const decision = FinalizeCommandRules.decide(target, command);
      if (decision === 'ignore') return;
      await complete(result, receivedAt, decision === 'apply-mode');
    });
  }
}
