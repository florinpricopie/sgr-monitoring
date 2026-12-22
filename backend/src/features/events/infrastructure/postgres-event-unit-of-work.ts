import { Injectable } from '@nestjs/common';
import { DeviceChangeOutbox } from '../../../infrastructure/database/device-change-outbox';
import type { EventTransaction, EventUnitOfWork } from '../application/event-unit-of-work';
import { PostgresEventRepository } from './postgres-event.repository';

@Injectable()
export class PostgresEventUnitOfWork implements EventUnitOfWork {
  constructor(private readonly outbox: DeviceChangeOutbox) {}

  run<T>(deviceId: string, work: (transaction: EventTransaction) => Promise<T>): Promise<T> {
    return this.outbox.transaction(deviceId, (client, markChanged) => work({
      repository: new PostgresEventRepository(client, deviceId),
      markDetailChanged: () => markChanged('detail'),
    }));
  }
}
