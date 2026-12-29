import { NotificationsResolver } from './graphql/notifications.resolver';
import { Module } from '@nestjs/common';
import { DbModule } from '../../infrastructure/database/db.module';
import { MqttModule } from '../../infrastructure/mqtt/mqtt.module';
import { GetNotificationsHandler } from './application/get-notifications/get-notifications.handler';
import { NotificationRepository } from './application/notification.repository';
import { EventUnitOfWork } from './application/event-unit-of-work';
import { RecordDeviceEventHandler } from './application/record/record-device-event.handler';
import { PostgresNotificationRepository } from './infrastructure/postgres-notification.repository';
import { PostgresEventUnitOfWork } from './infrastructure/postgres-event-unit-of-work';
import { DeviceEventsSubscriber } from './mqtt/device-events.subscriber';

@Module({
  imports: [DbModule, MqttModule],
  exports: [NotificationsResolver],
  providers: [
    NotificationsResolver,
    DeviceEventsSubscriber,
    {
      provide: GetNotificationsHandler, inject: [NotificationRepository],
      useFactory: (notifications: NotificationRepository) => new GetNotificationsHandler(notifications),
    },
    { provide: NotificationRepository, useClass: PostgresNotificationRepository },
    { provide: EventUnitOfWork, useClass: PostgresEventUnitOfWork },
    {
      provide: RecordDeviceEventHandler,
      inject: [EventUnitOfWork],
      useFactory: (unitOfWork: EventUnitOfWork) => new RecordDeviceEventHandler(unitOfWork),
    },
  ],
})
export class DeviceEventsModule {}
