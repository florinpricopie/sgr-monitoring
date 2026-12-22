import type { RecordTelemetryCommand } from './record/record-telemetry.command';

export abstract class TelemetryRepository {
  abstract record(reading: RecordTelemetryCommand): Promise<void>;
}
