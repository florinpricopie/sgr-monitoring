import type { RecordTelemetryCommand } from '../../../../../src/features/telemetry/application/record/record-telemetry.command';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RecordTelemetryHandler } from '../../../../../src/features/telemetry/application/record/record-telemetry.handler';

const telemetry = {
  readingId: 'reading-01',
  fillPercent: 95.5,
  measuredAt: '2026-01-15T12:00:00.123456+02:00',
};

test('telemetry accepts both fill boundaries and rejects out-of-range readings before persistence', async t => {
  const repository = { record: t.mock.fn(async (_reading: RecordTelemetryCommand) => {}) };
  const handler = new RecordTelemetryHandler(repository);
  for (const fillPercent of [-0.01, 0, 100, 100.01, NaN, Infinity]) {
    await handler.execute({ ...telemetry, deviceId: 'sgr-01', fillPercent, incidentLocked: false });
  }
  assert.deepEqual(repository.record.mock.calls.map(call => call.arguments[0].fillPercent), [0, 100]);
});
