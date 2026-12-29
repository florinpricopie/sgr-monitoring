import { BadRequestException, Body, Controller, Put, NotFoundException, Param } from '@nestjs/common';
import { UpdateOwnerLanguageHandler } from '../application/update-owner-language/update-owner-language.handler';
import { apiErrors } from '../../../shared/http/api-errors';

@Controller('devices')
export class DevicesController {
  constructor(private readonly updateLanguage: UpdateOwnerLanguageHandler) {}

  @Put(':deviceId/owner-language')
  async setOwnerLanguage(@Param('deviceId') deviceId: string, @Body() body: unknown) {
    const language = body && typeof body === 'object' && 'language' in body ? body.language : undefined;
    const result = await this.updateLanguage.execute({ deviceId, language });
    if (result.kind === 'invalid-language') {
      throw new BadRequestException(apiErrors.invalidLanguage);
    }
    if (result.kind === 'device-not-found') {
      throw new NotFoundException(apiErrors.deviceNotFound);
    }
    return { ownerLanguage: result.ownerLanguage };
  }
}
