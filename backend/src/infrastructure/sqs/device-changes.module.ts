import { Module } from '@nestjs/common';
import { DeviceChangePublisher } from '../../shared/application/device-change-publisher';
import { createDeviceChangePublisher } from './sqs-device-change-publisher';

@Module({
  providers: [{ provide: DeviceChangePublisher, useFactory: createDeviceChangePublisher }],
  exports: [DeviceChangePublisher],
})
export class DeviceChangesModule {}
