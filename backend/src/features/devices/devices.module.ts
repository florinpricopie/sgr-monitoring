import { Module } from '@nestjs/common';
import { DbModule } from '../../infrastructure/database/db.module';
import { GetDevicesHandler } from './application/get-devices/get-devices.handler';
import { DeviceReadUnitOfWork } from './application/get-device-detail/device-read-unit-of-work';
import { PostgresDeviceReadUnitOfWork } from './infrastructure/postgres-device-read-unit-of-work';
import { GetDeviceDetailHandler } from './application/get-device-detail/get-device-detail.handler';
import { UpdateOwnerLanguageHandler } from './application/update-owner-language/update-owner-language.handler';
import { PostgresOwnerLanguageWriter } from './infrastructure/postgres-owner-language.writer';
import { DeviceRepository, OwnerLanguageWriter } from './application/device.repository';
import { DevicesController } from './http/devices.controller';
import { PostgresDeviceRepository } from './infrastructure/postgres-device.repository';

@Module({
  imports: [DbModule],
  controllers: [DevicesController],
  providers: [
    { provide: DeviceReadUnitOfWork, useClass: PostgresDeviceReadUnitOfWork },
    { provide: DeviceRepository, useClass: PostgresDeviceRepository },
    { provide: OwnerLanguageWriter, useClass: PostgresOwnerLanguageWriter },
    {
      provide: GetDevicesHandler, inject: [DeviceRepository],
      useFactory: (devices: DeviceRepository) => new GetDevicesHandler(devices),
    },
    {
      provide: GetDeviceDetailHandler, inject: [DeviceReadUnitOfWork],
      useFactory: (snapshots: DeviceReadUnitOfWork) => new GetDeviceDetailHandler(snapshots),
    },
    {
      provide: UpdateOwnerLanguageHandler, inject: [OwnerLanguageWriter],
      useFactory: (writer: OwnerLanguageWriter) => new UpdateOwnerLanguageHandler(writer),
    },
  ],
})
export class DevicesModule {}
