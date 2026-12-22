import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { RecordDeviceEventHandler } from '../application/record/record-device-event.handler';
import { MqttClient } from '../../../shared/mqtt-client';

const topicPattern = /^sgr\/devices\/([^/\u0000]+)\/events$/u;
const uuidPattern = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/iu;
const timestampPattern = /^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u;
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

function parseDeviceEvent(payload: Buffer) {
  if (payload.byteLength > 4096) return null;

  let message: unknown;
  try {
    message = JSON.parse(utf8Decoder.decode(payload));
  } catch {
    return null;
  }
  if (typeof message !== 'object' || message === null || Array.isArray(message)) return null;

  const { eventId, typeId, occurredAt } = message as Record<string, unknown>;
  if (
    typeof eventId !== 'string' || eventId.length !== 36 || !uuidPattern.test(eventId) ||
    typeof typeId !== 'number' || !Number.isInteger(typeId) || typeId < -32_768 || typeId > 32_767 ||
    typeof occurredAt !== 'string' || !timestampPattern.test(occurredAt)
  ) return null;

  const timestamp = new Date(occurredAt);
  if (!Number.isFinite(timestamp.getTime()) || timestamp.toISOString() !== occurredAt) return null;

  return { eventId: eventId.toLowerCase(), typeId, occurredAt };
}

@Injectable()
export class DeviceEventsSubscriber implements OnModuleInit {
  private readonly logger = new Logger(DeviceEventsSubscriber.name);

  constructor(private readonly mqtt: MqttClient, private readonly events: RecordDeviceEventHandler) {}

  onModuleInit(): void {
    this.mqtt.subscribe('sgr/devices/+/events', async (topic, payload) => {
      const match = topicPattern.exec(topic);
      if (!match) return;

      const event = parseDeviceEvent(payload);
      if (!event) return;

      const [, deviceId] = match;
      const result = await this.events.execute({ deviceId, ...event });
      if (result === 'unknown') return;

      // The write has committed. Return from the incoming handler so MQTT can process the outgoing PUBACK.
      const confirmation = JSON.stringify({ eventId: event.eventId });
      void this.mqtt.publish(`sgr/devices/${deviceId}/event-acks`, confirmation).catch((error: unknown) => {
        this.logger.warn(`Could not confirm event ${event.eventId}: ${String(error)}`);
      });
    });
  }
}
