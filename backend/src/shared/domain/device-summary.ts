import type { FreezeReason, Mode } from './device-mode';

export interface DeviceSummary {
  id: string;
  version: number;
  locationName: string;
  latitude: number;
  longitude: number;
  mode: Mode;
  modeName: string;
  freezeReason: FreezeReason | null;
  latestReading: {
    readingId: string;
    fillPercent: number;
    incidentLocked: boolean;
    measuredAt: string;
  } | null;
}
