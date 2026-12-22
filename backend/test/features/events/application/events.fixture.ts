import type { TestContext } from 'node:test';
import { GetNotificationsHandler } from '../../../../src/features/events/application/get-notifications/get-notifications.handler';
import { PostgresNotificationRepository } from '../../../../src/features/events/infrastructure/postgres-notification.repository';
import { DeviceEventsSubscriber } from '../../../../src/features/events/mqtt/device-events.subscriber';
import { RecordDeviceEventHandler } from '../../../../src/features/events/application/record/record-device-event.handler';
import { PostgresEventUnitOfWork } from '../../../../src/features/events/infrastructure/postgres-event-unit-of-work';
import { createDatabase, outbox } from '../../../support/persistence';
import { subscribe } from '../../../support/mqtt';

export async function eventsFixture(t: TestContext) {
  const database = await createDatabase(t);
  const recorder = new RecordDeviceEventHandler(new PostgresEventUnitOfWork(outbox(database)));
  const acknowledgements: [string, string][] = [];
  const mqtt = {
    subscribe: t.mock.fn(),
    async publish(topic: string, payload: string) {
      acknowledgements.push([topic, payload]);
    },
  };
  const subscriber = new DeviceEventsSubscriber(mqtt, recorder);
  const receive = subscribe(subscriber, mqtt, 'sgr/devices/+/events');
  const notifications = new GetNotificationsHandler(new PostgresNotificationRepository(database));
  return { database, recorder, receive, acknowledgements, notifications };
}
