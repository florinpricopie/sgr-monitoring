export abstract class MqttClient {
  abstract subscribe(filter: string, handler: (topic: string, payload: Buffer, receivedAt: Date) => Promise<void>): void;
  abstract publish(topic: string, payload: string): Promise<void>;
}
