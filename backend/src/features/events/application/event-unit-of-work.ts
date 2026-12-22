import type { EventRepository } from './event.repository';

export interface EventTransaction {
  repository: EventRepository;
  markDetailChanged(): void;
}

export abstract class EventUnitOfWork {
  abstract run<T>(deviceId: string, work: (transaction: EventTransaction) => Promise<T>): Promise<T>;
}
