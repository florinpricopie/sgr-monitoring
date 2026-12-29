import { CommandResolver } from './graphql/command.resolver';
import { Module, OnApplicationBootstrap } from '@nestjs/common';
import { DbModule } from '../../infrastructure/database/db.module';
import { MqttModule } from '../../infrastructure/mqtt/mqtt.module';
import { MqttService } from '../../infrastructure/mqtt/mqtt.service';
import { FinalizeCommandHandler } from './application/finalize/finalize-command.handler';
import { GetCommandStatusHandler } from './application/get-status/get-command-status.handler';
import { CommandPublisher } from './application/command-publisher';
import { CommandExpiryWorker } from './infrastructure/command-expiry.worker';
import { ExpirePendingCommandsHandler } from './application/expire-pending/expire-pending-commands.handler';
import { CommandExpiry, CommandFinalizer, CommandReader, CommandRepository } from './application/command.repository';
import { RepublishPendingHandler } from './application/republish-pending/republish-pending.handler';
import { CreateCommandHandler } from './application/create/create-command.handler';
import { CommandsController } from './http/commands.controller';
import { MqttCommandPublisher } from './infrastructure/mqtt-command-publisher';
import { PostgresCommandRepository } from './infrastructure/postgres-command.repository';
import { CommandResultsSubscriber } from './mqtt/command-results.subscriber';

@Module({
  imports: [DbModule, MqttModule],
  controllers: [CommandsController],
  exports: [CommandResolver],
  providers: [
    CommandResolver,
    CommandResultsSubscriber,
    PostgresCommandRepository,
    CommandExpiryWorker,
    { provide: CommandExpiry, useExisting: PostgresCommandRepository },
    {
      provide: ExpirePendingCommandsHandler, inject: [CommandExpiry],
      useFactory: (commands: CommandExpiry) => new ExpirePendingCommandsHandler(commands),
    },
    {
      provide: FinalizeCommandHandler, inject: [CommandFinalizer],
      useFactory: (finalizer: CommandFinalizer) => new FinalizeCommandHandler(finalizer),
    },
    {
      provide: GetCommandStatusHandler, inject: [CommandReader],
      useFactory: (reader: CommandReader) => new GetCommandStatusHandler(reader),
    },
    { provide: CommandReader, useExisting: PostgresCommandRepository },
    { provide: CommandFinalizer, useExisting: PostgresCommandRepository },
    { provide: CommandRepository, useExisting: PostgresCommandRepository },
    {
      provide: CreateCommandHandler,
      inject: [CommandRepository, CommandPublisher],
      useFactory: (repository: CommandRepository, publisher: CommandPublisher) => new CreateCommandHandler(repository, publisher),
    },
    {
      provide: RepublishPendingHandler,
      inject: [CommandRepository, CommandPublisher],
      useFactory: (repository: CommandRepository, publisher: CommandPublisher) => new RepublishPendingHandler(repository, publisher),
    },
    { provide: CommandPublisher, useClass: MqttCommandPublisher },
  ],
})
export class CommandsModule implements OnApplicationBootstrap {
  constructor(
    private readonly mqtt: MqttService,
    private readonly recovery: RepublishPendingHandler,
    private readonly expiry: CommandExpiryWorker,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.mqtt.start();
    await this.recovery.execute();
    this.expiry.start();
  }
}
