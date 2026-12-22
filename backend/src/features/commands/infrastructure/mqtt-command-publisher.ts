import { Injectable, Logger } from '@nestjs/common';
import type { CommandPublisher, CreatedCommand } from '../application/command-publisher';
import { MqttService } from '../../../infrastructure/mqtt/mqtt.service';

@Injectable()
export class MqttCommandPublisher implements CommandPublisher {
  private readonly logger = new Logger(MqttCommandPublisher.name);

  constructor(private readonly mqtt: MqttService) {}

  publish(command: CreatedCommand): void {
    const { commandId, deviceId, type, mode, freezeReason, expiresAt } = command;
    const payload = JSON.stringify({
      commandId,
      type,
      mode: mode ?? undefined,
      freezeReason: freezeReason ?? undefined,
      expiresAt: expiresAt.toISOString(),
    });

    void this.mqtt.publish(`sgr/devices/${deviceId}/commands`, payload).catch((error: unknown) => {
      this.logger.error(`Failed to publish command ${commandId}`, error);
    });
  }
}
