import type { TelemetryRepository } from '../telemetry.repository';
import type { RecordTelemetryCommand } from './record-telemetry.command';
import { RecordTelemetryRules } from './record-telemetry.rules';

export class RecordTelemetryHandler {
  constructor(private readonly repository: TelemetryRepository) {}

  async execute(command: RecordTelemetryCommand): Promise<void> {
    if (!RecordTelemetryRules.isValidFillPercent(command.fillPercent)) return;
    await this.repository.record(command);
  }
}
