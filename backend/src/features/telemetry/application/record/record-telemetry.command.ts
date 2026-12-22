import type { ModeState } from '../../../../shared/domain/mode-state';

export interface RecordTelemetryCommand {
  readonly deviceId: string;
  readonly modeState?: ModeState;
  readonly readingId: string;
  readonly fillPercent: number;
  readonly incidentLocked: boolean;
  readonly measuredAt: string;
}
