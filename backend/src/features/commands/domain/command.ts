import type { CommandStatus } from '../../../shared/domain/command-status';
import type { FreezeReason, Mode } from '../../../shared/domain/device-mode';

export type CommandRequest =
  | { type: 'setMode'; mode: Mode; freezeReason?: FreezeReason }
  | { type: Exclude<CommandStatus['type'], 'setMode'> };
