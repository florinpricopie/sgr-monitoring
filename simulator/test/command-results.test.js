import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { DeviceSimulator } from '../src/device-simulator.js';
import { EventQueue } from '../src/event-queue.js';

for (const [type, reasonCode] of [
  ['replaceBag', 'FILL_THRESHOLD_NOT_REACHED'],
  ['resolveIncident', 'NO_OPEN_INCIDENT'],
  ['simulateDoorOpen', 'DEVICE_NOT_ACCEPTING'],
  ['unsupported', 'UNKNOWN_COMMAND'],
  ['setMode', 'COMMAND_EXPIRED'],
]) {
  test(`stores and replays ${reasonCode} without reapplying the command`, t => {
    const queue = new EventQueue(':memory:');
    t.after(() => queue.close());
    const device = new DeviceSimulator('sgr-01', { initialFillPercent: 50, initialMode: 'maintenance' }, queue);
    const commandId = randomUUID();
    const expiresAt = type === 'setMode' ? 0 : Date.now() + 10000;
    const result = device.applyCommand({ commandId, type, expiresAt });
    assert.deepEqual(result, { commandId, status: 'failed', reasonCode });
    assert.deepEqual(device.applyCommand({ commandId, type: 'setMode', mode: 'active', expiresAt: Date.now() + 10000 }), result);
  });
}

test('replays a legacy failure as text', t => {
  const queue = new EventQueue(':memory:');
  t.after(() => queue.close());
  const commandResult = { commandId: randomUUID(), status: 'failed', reason: 'Aparatul nu are un incident deschis.' };
  queue.recordTransition('sgr-01', { commandResult });
  assert.deepEqual(queue.readCommandResult('sgr-01', commandResult.commandId), commandResult);
});
