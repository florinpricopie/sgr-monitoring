import { parseModeState } from '../../../shared/domain/mode-state';
import type { RecordTelemetryCommand } from '../application/record/record-telemetry.command';

const topicPattern = /^sgr\/devices\/([^/\u0000]+)\/telemetry$/u;
const timestampPattern = /^(?!0000)(\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01]))T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.(\d{1,6}))?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/u;
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

function parseMeasuredAt(value: string): string | null {
  const match = timestampPattern.exec(value);
  if (!match) return null;

  const [, date, fraction] = match;
  const midnight = new Date(`${date}T00:00:00Z`);
  if (midnight.toISOString().slice(0, 10) !== date) return null;

  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime())) return null;

  const utc = instant.toISOString();
  if (utc.length !== 24 || utc.startsWith('0000-')) return null;

  // Date resolves the offset in milliseconds. Preserve the submitted fractional digits for PostgreSQL.
  return `${utc.slice(0, 19)}.${fraction ?? '000'}Z`;
}

export function parseTelemetryReading(topic: string, payload: Buffer): RecordTelemetryCommand | null {
  const match = topicPattern.exec(topic);
  if (!match || payload.byteLength > 4096) return null;

  let message: unknown;
  try {
    message = JSON.parse(utf8Decoder.decode(payload));
  } catch {
    return null;
  }

  if (typeof message !== 'object' || message === null || Array.isArray(message)) return null;

  const { readingId, fillPercent, incidentLocked, measuredAt, modeState } = message as Record<string, unknown>;
  if (
    typeof readingId !== 'string' || readingId.length > 128 || readingId.trim().length === 0 ||
    /[\u0000\uD800-\uDFFF]/u.test(readingId) ||
    typeof fillPercent !== 'number' ||
    (incidentLocked !== undefined && typeof incidentLocked !== 'boolean') ||
    typeof measuredAt !== 'string'
  ) {
    return null;
  }

  const timestamp = parseMeasuredAt(measuredAt);
  const state = parseModeState(modeState);
  if (!timestamp || (modeState !== undefined && !state)) return null;

  return {
    deviceId: match[1], readingId, fillPercent, incidentLocked: incidentLocked ?? false,
    measuredAt: timestamp, ...(state && { modeState: state }),
  };
}
