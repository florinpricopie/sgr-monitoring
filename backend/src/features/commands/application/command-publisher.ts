import type { CommandRequest } from '../domain/command';
import type { FreezeReason, Mode } from '../../../shared/domain/device-mode';

export type CreatedCommand = {
  commandId: string;
  deviceId: string;
  type: CommandRequest['type'];
  mode: Mode | null;
  freezeReason: FreezeReason | null;
  expiresAt: Date;
};

export abstract class CommandPublisher {
  abstract publish(command: CreatedCommand): void;
}
