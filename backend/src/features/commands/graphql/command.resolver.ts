import { Injectable } from '@nestjs/common';
import { isCommandId } from '../../../shared/domain/command-status';
import { MissingResource } from '../../../shared/graphql/missing-resource';
import { GetCommandStatusHandler } from '../application/get-status/get-command-status.handler';

@Injectable()
export class CommandResolver {
  constructor(private readonly status: GetCommandStatusHandler) {}

  async command({ deviceId, commandId }: { deviceId: string; commandId: string }) {
    if (deviceId.includes('\0') || !isCommandId(commandId)) throw new MissingResource('COMMAND_NOT_FOUND');
    const result = await this.status.execute({ deviceId, commandId });
    if (!result) throw new MissingResource('COMMAND_NOT_FOUND');
    return result;
  }
}
