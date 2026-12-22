import type { ModeState } from '../../../shared/domain/mode-state';
import type { CommandRequest } from '../domain/command';
import type { CommandStatus } from '../../../shared/domain/command-status';
import type { CreatedCommand } from './command-publisher';

export type CreationResult =
  | { kind: 'created'; command: CreatedCommand }
  | { kind: 'device-not-found' }
  | { kind: 'conflict'; commandId?: string };

export type CommandResult = {
  deviceId: string;
  commandId: string;
} & (
  | { status: 'applied'; reason: null; modeState?: ModeState }
  | { status: 'failed'; reason: string }
);

export abstract class CommandRepository {
  abstract create(deviceId: string, request: CommandRequest, lifetimeSeconds: number): Promise<CreationResult>;
  abstract listPending(): Promise<CreatedCommand[]>;
}

export abstract class CommandExpiry {
  abstract overdueDevices(limit: number): Promise<string[]>;
  abstract tryExpire(deviceId: string): Promise<void>;
}

export abstract class CommandReader {
  abstract find(deviceId: string, commandId: string): Promise<CommandStatus | null>;
}

export type FinalizationTarget = Pick<CommandStatus, 'type' | 'status'> & { expiresAt: Date };
export type CompleteCommand = (result: CommandResult, receivedAt: Date, applyMode: boolean) => Promise<void>;
export type FinalizationWork = (target: FinalizationTarget, complete: CompleteCommand) => Promise<void>;

export abstract class CommandFinalizer {
  abstract withCommand(deviceId: string, commandId: string, work: FinalizationWork): Promise<void>;
}
