import { Injectable, OnModuleInit } from '@nestjs/common';
import { MqttClient } from '../../../shared/mqtt-client';
import { parseTelemetryReading } from './telemetry-reading';
import { RecordTelemetryHandler } from '../application/record/record-telemetry.handler';

@Injectable()
export class TelemetrySubscriber implements OnModuleInit {
  constructor(private readonly mqtt: MqttClient, private readonly telemetry: RecordTelemetryHandler) {}

  onModuleInit(): void {
    this.mqtt.subscribe('sgr/devices/+/telemetry', async (topic, payload) => {
      const reading = parseTelemetryReading(topic, payload);
      if (reading) await this.telemetry.execute(reading);
    });
  }
}
