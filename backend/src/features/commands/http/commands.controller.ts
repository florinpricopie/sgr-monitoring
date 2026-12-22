import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { isCommandId, type CommandStatus } from '../../../shared/domain/command-status';
import { CreateCommandHandler } from '../application/create/create-command.handler';
import { GetCommandStatusHandler } from '../application/get-status/get-command-status.handler';
import { apiErrors } from '../../../shared/http/api-errors';

@Controller('devices/:deviceId/commands')
export class CommandsController {
  constructor(private readonly creator: CreateCommandHandler, private readonly reader: GetCommandStatusHandler) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async create(@Param('deviceId') deviceId: string, @Body() body: unknown): Promise<{ commandId: string }> {
    const result = await this.creator.execute({ deviceId, request: body });
    if (result.kind === 'invalid-command') throw new BadRequestException(apiErrors.invalidCommand);
    if (result.kind === 'device-not-found') throw new NotFoundException(apiErrors.deviceNotFound);
    if (result.kind === 'conflict') {
      throw new ConflictException({ ...apiErrors.pendingCommand, commandId: result.commandId });
    }

    return { commandId: result.command.commandId };
  }

  @Get(':commandId')
  @Header('Cache-Control', 'no-store')
  async find(
    @Param('deviceId') deviceId: string,
    @Param('commandId') commandId: string,
  ): Promise<CommandStatus> {
    if (deviceId.includes('\0') || !isCommandId(commandId)) throw new NotFoundException(apiErrors.commandNotFound);

    const command = await this.reader.execute({ deviceId, commandId });
    if (!command) throw new NotFoundException(apiErrors.commandNotFound);
    return command;
  }
}
