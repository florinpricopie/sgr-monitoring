import { Module } from '@nestjs/common';
import { DbModule } from '../../infrastructure/database/db.module';
import { MqttModule } from '../../infrastructure/mqtt/mqtt.module';
import { RecordTelemetryHandler } from './application/record/record-telemetry.handler';
import { TelemetryRepository } from './application/telemetry.repository';
import { PostgresTelemetryRepository } from './infrastructure/postgres-telemetry.repository';
import { TelemetrySubscriber } from './mqtt/telemetry.subscriber';

@Module({
  imports: [DbModule, MqttModule],
  providers: [
    TelemetrySubscriber,
    { provide: TelemetryRepository, useClass: PostgresTelemetryRepository },
    {
      provide: RecordTelemetryHandler, inject: [TelemetryRepository],
      useFactory: (repository: TelemetryRepository) => new RecordTelemetryHandler(repository),
    },
  ],
})
export class TelemetryModule {}
