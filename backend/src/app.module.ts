import { Module } from '@nestjs/common';
import { DbModule } from './infrastructure/database/db.module';
import { DatabaseService } from './infrastructure/database/database.service';
import { ReadinessHandler } from './shared/application/readiness.handler';
import { ReadinessController } from './shared/http/readiness.controller';
import { CommandsModule } from './features/commands/commands.module';
import { DevicesModule } from './features/devices/devices.module';
import { DeviceEventsModule } from './features/events/device-events.module';
import { TelemetryModule } from './features/telemetry/telemetry.module';
import { DevicesResolver } from './features/devices/graphql/devices.resolver';
import { CommandResolver } from './features/commands/graphql/command.resolver';
import { NotificationsResolver } from './features/events/graphql/notifications.resolver';
import { GraphqlEndpoint, QueryRoot } from './shared/graphql/graphql.endpoint';

export function createQueryRoot(
  deviceQueries: DevicesResolver,
  commands: CommandResolver,
  inbox: NotificationsResolver,
) {
  return new QueryRoot({
    devicesConnection: deviceQueries.devicesConnection.bind(deviceQueries),
    device: deviceQueries.device.bind(deviceQueries),
    command: commands.command.bind(commands),
    notifications: inbox.notifications.bind(inbox),
  });
}

@Module({
  controllers: [GraphqlEndpoint, ReadinessController],
  providers: [{
    provide: ReadinessHandler, inject: [DatabaseService],
    useFactory: (database: DatabaseService) => new ReadinessHandler(database),
  }, {
    provide: QueryRoot,
    inject: [DevicesResolver, CommandResolver, NotificationsResolver],
    useFactory: createQueryRoot,
  }],
  imports: [DbModule, DeviceEventsModule, DevicesModule, TelemetryModule, CommandsModule],
})
export class AppModule {}
