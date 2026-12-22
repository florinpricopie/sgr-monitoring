import type { OnApplicationShutdown } from '@nestjs/common';
import { SendMessageCommand, SQSClient } from '@aws-sdk/client-sqs';
import type { DeviceChange, DeviceChangePublisher } from '../../shared/application/device-change-publisher';

export class SqsDeviceChangePublisher implements DeviceChangePublisher, OnApplicationShutdown {
  constructor(private readonly queueUrl: string, private readonly client: SQSClient) {}

  async publish(change: DeviceChange): Promise<void> {
    await this.client.send(new SendMessageCommand({
      QueueUrl: this.queueUrl,
      MessageBody: JSON.stringify(change),
    }), { abortSignal: AbortSignal.timeout(3000) });
  }

  onApplicationShutdown(): void {
    this.client.destroy();
  }
}

export function createDeviceChangePublisher(): DeviceChangePublisher | null {
  const queueUrl = process.env.DEVICE_CHANGES_QUEUE_URL?.trim();
  if (!queueUrl) return null;

  return new SqsDeviceChangePublisher(queueUrl, new SQSClient({
    useQueueUrlAsEndpoint: !process.env.AWS_ENDPOINT_URL_SQS,
    maxAttempts: 2,
  }));
}
