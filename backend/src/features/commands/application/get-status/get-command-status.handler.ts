import type { CommandReader } from '../command.repository';
import type { GetCommandStatusQuery } from './get-command-status.query';

export class GetCommandStatusHandler {
  constructor(private readonly reader: CommandReader) {}

  execute({ deviceId, commandId }: GetCommandStatusQuery) {
    return this.reader.find(deviceId, commandId);
  }
}
