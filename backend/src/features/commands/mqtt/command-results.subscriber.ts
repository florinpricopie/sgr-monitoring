import { Injectable, OnModuleInit } from '@nestjs/common';
import { MqttClient } from '../../../shared/mqtt-client';
import { parseCommandResult } from './parse-command-result';
import { FinalizeCommandHandler } from '../application/finalize/finalize-command.handler';

@Injectable()
export class CommandResultsSubscriber implements OnModuleInit {
  constructor(
    private readonly mqtt: MqttClient,
    private readonly finalizer: FinalizeCommandHandler,
  ) {}

  onModuleInit(): void {
    this.mqtt.subscribe('sgr/devices/+/command-results', async (topic, payload, receivedAt) => {
      const result = parseCommandResult(topic, payload);
      if (result) await this.finalizer.execute({ result, receivedAt });
    });
  }
}
