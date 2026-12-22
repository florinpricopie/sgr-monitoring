import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RecordTelemetryRules } from '../../../../../src/features/telemetry/application/record/record-telemetry.rules';

test('fill percent accepts fractional measurements only within the closed interval from 0 to 100', () => {
  for (const value of [0, 0.01, 99.99, 100]) assert.ok(RecordTelemetryRules.isValidFillPercent(value));
  for (const value of [-Infinity, -0.01, 100.01, Infinity, NaN]) {
    assert.equal(RecordTelemetryRules.isValidFillPercent(value), false);
  }
});
