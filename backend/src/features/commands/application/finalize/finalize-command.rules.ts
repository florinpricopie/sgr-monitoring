import type { FinalizationTarget } from '../command.repository';
import type { FinalizeCommand } from './finalize-command.command';

export class FinalizeCommandRules {
  static decide(target: FinalizationTarget, { result, receivedAt }: FinalizeCommand) {
    if (target.status !== 'pending' || receivedAt >= target.expiresAt) return 'ignore';
    return target.type === 'setMode' && result.status === 'applied' ? 'apply-mode' : 'status-only';
  }
}
