import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { CreateCommandHandler } from '../application/create/create-command.handler';
import { apiErrors } from '../../../shared/http/api-errors';

@Controller('devices/:deviceId/commands')
export class CommandsController {
  constructor(private readonly creator: CreateCommandHandler) {}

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
}
