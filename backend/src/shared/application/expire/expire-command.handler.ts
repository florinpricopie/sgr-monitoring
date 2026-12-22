import type { ExpireCommand } from './expire-command.command';
import { ExpireCommandRules } from './expire-command.rules';

export class ExpireCommandHandler {
  async execute(command: ExpireCommand, expire: () => Promise<void>): Promise<'wait' | 'continue'> {
    const decision = ExpireCommandRules.decide(command);
    if (decision === 'wait') return 'wait';
    if (decision === 'expire') await expire();
    return 'continue';
  }
}
