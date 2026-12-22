import { DeviceChangeOutbox } from './device-change-outbox';
import { CommandTransactions } from './command-transactions';
import { Module } from '@nestjs/common';
import { DeviceChangesModule } from '../sqs/device-changes.module';
import { DatabaseService } from './database.service';

@Module({
  imports: [DeviceChangesModule],
  providers: [DatabaseService, CommandTransactions, DeviceChangeOutbox],
  exports: [DatabaseService, CommandTransactions, DeviceChangeOutbox],
})
export class DbModule {}
