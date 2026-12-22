import { BeforeApplicationShutdown, Injectable, Logger } from '@nestjs/common';
import { connect } from 'mqtt';
import type { MqttClient } from 'mqtt';

type MessageHandler = (topic: string, payload: Buffer, receivedAt: Date) => Promise<void>;

@Injectable()
export class MqttService implements BeforeApplicationShutdown {
  private readonly client: MqttClient;
  private readonly logger = new Logger(MqttService.name);
  private readonly handlers = new Map<string, MessageHandler>();
  private readonly inFlight = new Set<Promise<void>>();
  private ready?: Promise<void>;
  private closing = false;

  constructor() {
    const url = process.env.MQTT_URL;
    if (!url) throw new Error('MQTT_URL is required');

    this.client = connect(url, {
      clean: false,
      clientId: 'sgr-monitoring-backend',
      manualConnect: true,
      resubscribe: false,
      reconnectOnConnackError: true,
      reconnectPeriod: 1_000,
      connectTimeout: 5_000,
    });

    this.client.on('error', (error) => this.logger.warn(error.message));
    this.client.handleMessage = (packet, done) => {
      const receivedAt = new Date();
      if (this.closing) {
        done(new Error('MQTT client is shutting down'));
        return;
      }

      const connection = this.client.stream;
      const payload = typeof packet.payload === 'string' ? Buffer.from(packet.payload) : packet.payload;
      const processing = this.dispatch(packet.topic, payload, receivedAt);
      this.inFlight.add(processing);

      void processing.then(
        () => {
          if (connection !== this.client.stream || connection.destroyed) {
            done(new Error('MQTT connection closed while processing a message'));
          } else {
            done();
          }
        },
        (error: unknown) => {
          this.logger.error('Failed to process MQTT message', error);
          // Leave the message unacknowledged so the broker can redeliver it to this session.
          connection.destroy();
          done(new Error('MQTT message processing failed'));
        },
      ).finally(() => this.inFlight.delete(processing));
    };
  }

  subscribe(filter: string, handler: MessageHandler): void {
    if (this.ready) throw new Error('Register MQTT subscriptions before starting the connection');

    this.handlers.set(filter, handler);
  }

  start(): Promise<void> {
    return this.ready ??= new Promise<void>((resolve, reject) => {
      const filters = [...this.handlers.keys()];
      const timeout = setTimeout(() => reject(new Error('Timed out subscribing to MQTT topics')), 15_000);

      this.client.on('connect', () => {
        const connection = this.client.stream;
        void this.client.subscribeAsync(filters, { qos: 1 }).then((granted) => {
          if (connection !== this.client.stream || connection.destroyed) return;
          const acknowledged = new Set(granted.filter(({ qos }) => qos === 1).map(({ topic }) => topic));
          if (!filters.every((filter) => acknowledged.has(filter))) {
            throw new Error('Broker did not grant QoS 1 for every subscription');
          }

          clearTimeout(timeout);
          this.logger.log(`Subscribed to ${filters.join(', ')}`);
          resolve();
        }).catch((error: unknown) => {
          if (this.closing || connection.destroyed) return;

          this.logger.error('Failed to subscribe to MQTT topics', error);
          connection.destroy();
        });
      });

      this.client.connect();
    });
  }

  async publish(topic: string, payload: string): Promise<void> {
    await this.client.publishAsync(topic, payload, { qos: 1 });
  }

  private async dispatch(topic: string, payload: Buffer, receivedAt: Date): Promise<void> {
    for (const handle of this.handlers.values()) {
      await handle(topic, payload, receivedAt);
    }
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.closing = true;
    await Promise.allSettled(this.inFlight);
    if (this.ready) await this.client.endAsync(true);
  }
}
