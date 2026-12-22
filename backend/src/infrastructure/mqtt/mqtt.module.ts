import { Module } from '@nestjs/common';
import { MqttClient } from '../../shared/mqtt-client';
import { MqttService } from './mqtt.service';

@Module({
  providers: [MqttService, { provide: MqttClient, useExisting: MqttService }],
  exports: [MqttService, MqttClient],
})
export class MqttModule {}
