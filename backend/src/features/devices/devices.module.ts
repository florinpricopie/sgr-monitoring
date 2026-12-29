import { Module } from '@nestjs/common';
import { DbModule } from '../../infrastructure/database/db.module';
import { GetDevicesHandler } from './application/get-devices/get-devices.handler';
import { GetDeviceDetailHandler } from './application/get-device-detail/get-device-detail.handler';
import { UpdateOwnerLanguageHandler } from './application/update-owner-language/update-owner-language.handler';
import { PostgresOwnerLanguageWriter } from './infrastructure/postgres-owner-language.writer';
import { DeviceRepository, OwnerLanguageWriter } from './application/device.repository';
import { DevicesResolver } from './graphql/devices.resolver';
import { DevicesController } from './http/devices.controller';
import { PostgresDeviceRepository } from './infrastructure/postgres-device.repository';

@Module({
  imports: [DbModule],
  controllers: [DevicesController],
  exports: [DevicesResolver],
  providers: [
    DevicesResolver,
    { provide: DeviceRepository, useClass: PostgresDeviceRepository },
    { provide: OwnerLanguageWriter, useClass: PostgresOwnerLanguageWriter },
    {
      provide: GetDevicesHandler, inject: [DeviceRepository],
      useFactory: (devices: DeviceRepository) => new GetDevicesHandler(devices),
    },
    {
      provide: GetDeviceDetailHandler, inject: [DeviceRepository],
      useFactory: (devices: DeviceRepository) => new GetDeviceDetailHandler(devices),
    },
    {
      provide: UpdateOwnerLanguageHandler, inject: [OwnerLanguageWriter],
      useFactory: (writer: OwnerLanguageWriter) => new UpdateOwnerLanguageHandler(writer),
    },
  ],
})
export class DevicesModule {}
