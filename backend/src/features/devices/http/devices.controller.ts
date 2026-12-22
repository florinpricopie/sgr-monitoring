import { BadRequestException, Body, Controller, Put, Get, Header, NotFoundException, Param } from '@nestjs/common';
import { GetDevicesHandler } from '../application/get-devices/get-devices.handler';
import { GetDeviceDetailHandler } from '../application/get-device-detail/get-device-detail.handler';
import { UpdateOwnerLanguageHandler } from '../application/update-owner-language/update-owner-language.handler';
import { apiErrors } from '../../../shared/http/api-errors';

@Controller('devices')
export class DevicesController {
  constructor(
    private readonly catalog: GetDevicesHandler,
    private readonly details: GetDeviceDetailHandler,
    private readonly updateLanguage: UpdateOwnerLanguageHandler,
  ) {}

  @Get()
  list() {
    return this.catalog.execute();
  }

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

  @Get(':deviceId')
  @Header('Cache-Control', 'private, no-store')
  async detail(@Param('deviceId') deviceId: string) {
    if (deviceId.includes('\0')) throw new NotFoundException(apiErrors.deviceNotFound);
    const device = await this.details.execute({ deviceId });
    if (!device) throw new NotFoundException(apiErrors.deviceNotFound);
    return device;
  }
}
