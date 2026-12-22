import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { parseCommandResult } from '../../../src/features/commands/mqtt/parse-command-result';
import { parseTelemetryReading } from '../../../src/features/telemetry/mqtt/telemetry-reading';

const commandId = randomUUID();
const state = { version: 3, commandId, mode: 'maintenance', freezeReason: 'waitingForReturo' };
const result = (modeState: unknown, extra = {}) => parseCommandResult('sgr/devices/a/command-results',
  Buffer.from(JSON.stringify({ commandId, status: 'applied', modeState, ...extra })));
const telemetry = (modeState: unknown) => parseTelemetryReading('sgr/devices/a/telemetry',
  Buffer.from(JSON.stringify({ readingId: 'r', fillPercent: 20, measuredAt: new Date().toISOString(), modeState })));

test('validate the entire mode snapshot on both MQTT topics', () => {
  for (const bad of [null, {}, ...[
    { version: -1 }, { version: 1.5 }, { version: Number.MAX_SAFE_INTEGER + 1 },
    { version: 0 }, { commandId: null }, { commandId: 'invalid' }, { mode: 'active' },
    { mode: 'other' }, { freezeReason: 'unknown' }, { freezeReason: undefined },
  ].map(fields => ({ ...state, ...fields }))]) {
    assert.equal(result(bad), null);
    assert.equal(telemetry(bad), null);
  }
  assert.equal(result(state, { commandId: randomUUID() }), null);
  assert.equal(result(state, { status: 'failed', reason: 'failed' }), null);
  const parsed = result(state);
  assert.ok(parsed?.status === 'applied');
  assert.deepEqual(parsed.modeState, state);
  assert.deepEqual(telemetry(state)?.modeState, state);
  assert.equal(telemetry({ ...state, version: 0, commandId: null })?.modeState?.version, 0);
  assert.ok(telemetry(undefined));
  assert.ok(result(undefined));
});
