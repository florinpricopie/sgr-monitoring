import type { ExpireCommand } from './expire-command.command';

export class ExpireCommandRules {
  static decide({ remainingMs, resultInFlight }: ExpireCommand) {
    if (remainingMs > 0) return 'keep';
    return resultInFlight ? 'wait' : 'expire';
  }
}
