import type { CommandResult } from '../command.repository';

export interface FinalizeCommand {
  readonly result: CommandResult;
  readonly receivedAt: Date;
}
