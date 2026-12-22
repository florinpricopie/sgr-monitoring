import type { RecordTelemetryCommand } from '../../../../src/features/telemetry/application/record/record-telemetry.command';
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { RecordTelemetryHandler } from '../../../../src/features/telemetry/application/record/record-telemetry.handler';
import { TelemetrySubscriber } from '../../../../src/features/telemetry/mqtt/telemetry.subscriber';
import { encode, subscribe } from '../../../support/mqtt';

const telemetry = {
  readingId: 'reading-01',
  fillPercent: 95.5,
  measuredAt: '2026-01-15T12:00:00.123456+02:00',
};

function telemetrySubscriber(t: TestContext) {
  const mqtt = { subscribe: t.mock.fn(), publish: async () => {} };
  const readings: RecordTelemetryCommand[] = [];
  const handler = new RecordTelemetryHandler({ async record(reading) { readings.push(reading); } });
  const ingest = subscribe(new TelemetrySubscriber(mqtt, handler), mqtt, 'sgr/devices/+/telemetry');
  return { ingest, readings };
}

test('telemetry ingestion normalizes timestamps, preserves microseconds and supports older messages', async (t) => {
  const { ingest, readings } = telemetrySubscriber(t);

  await ingest('sgr/devices/sgr-01/telemetry', encode(telemetry));
  await ingest('sgr/devices/sgr-03/telemetry', encode({
    readingId: 'reading-03', fillPercent: 100, incidentLocked: true, measuredAt: '2026-01-15T10:00:00Z',
  }));

  assert.deepEqual(readings, [
    { ...telemetry, deviceId: 'sgr-01', incidentLocked: false, measuredAt: '2026-01-15T10:00:00.123456Z' },
    { deviceId: 'sgr-03', readingId: 'reading-03', fillPercent: 100, incidentLocked: true, measuredAt: '2026-01-15T10:00:00.000Z' },
  ]);
});

test('telemetry ingestion skips malformed readings and messages from other topics', async (t) => {
  const { ingest, readings } = telemetrySubscriber(t);

  await ingest('sgr/devices/sgr-01/events', encode(telemetry));
  for (const payload of [
    encode({ ...telemetry, fillPercent: 101 }),
    encode({ ...telemetry, incidentLocked: 'true' }),
    encode({ ...telemetry, measuredAt: '2026-02-30T10:00:00Z' }),
    Buffer.from([0xff]),
    Buffer.concat([encode(telemetry), Buffer.alloc(4096, ' ')]),
  ]) {
    await ingest('sgr/devices/sgr-01/telemetry', payload);
  }

  assert.equal(readings.length, 0);
});
