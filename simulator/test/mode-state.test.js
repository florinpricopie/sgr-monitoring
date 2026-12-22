import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { parseCommand } from '../src/commands.js';
import { DeviceSimulator } from '../src/device-simulator.js';
import { EventQueue } from '../src/event-queue.js';

function database(t) {
  const dir = mkdtempSync(join(tmpdir(), 'sgr-mode-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, 'events.sqlite');
}

function command(mode, extra = {}) {
  return parseCommand(Buffer.from(JSON.stringify({
    commandId: randomUUID(), type: 'setMode', mode, expiresAt: new Date(Date.now() + 10000).toISOString(), ...extra,
  })));
}

test('replays the original snapshot after Unfreeze and a real SQLite restart', t => {
  const path = database(t);
  const store = new EventQueue(path);
  const machine = new DeviceSimulator('sgr-01', { initialFillPercent: 99 }, store);
  const freeze = command('maintenance', { freezeReason: 'waitingForReturo' });
  const result = machine.applyCommand(freeze);
  assert.deepEqual(result.modeState, {
    mode: 'maintenance', freezeReason: 'waitingForReturo', version: 1, commandId: freeze.commandId,
  });
  const action = type => machine.applyCommand({ commandId: randomUUID(), type, expiresAt: Date.now() + 10000 });
  assert.equal(action('replaceBag').status, 'applied');
  assert.equal(action('simulateDoorOpen').status, 'failed');
  assert.deepEqual(machine.modeState, result.modeState);
  const resume = command('active');
  machine.applyCommand(resume);
  action('simulateDoorOpen');
  action('resolveIncident');
  store.close();

  const reopened = new EventQueue(path);
  t.after(() => reopened.close());
  const restored = new DeviceSimulator('sgr-01', {}, reopened);
  assert.deepEqual(restored.applyCommand(freeze), result);
  assert.deepEqual(restored.modeState, { mode: 'active', freezeReason: null, version: 2, commandId: resume.commandId });
  assert.equal(restored.applyCommand(command('active')).modeState.version, 3);
});

test('missing SQLite state resumes from backend detail and deduplicates the bootstrapped command', t => {
  const store = new EventQueue(':memory:');
  t.after(() => store.close());
  const old = command('maintenance');
  const bootstrap = { mode: old.mode, freezeReason: null, modeVersion: 12, lastModeCommandId: old.commandId };
  const device = new DeviceSimulator('sgr-02', { initialFillPercent: 20, bootstrap }, store);
  assert.equal(device.applyCommand(old).modeState.version, 12);
  assert.equal(device.applyCommand(command('active')).modeState.version, 13);
});

test('legacy SQLite preserves local mode and only imports a matching reason', t => {
  const path = database(t);
  const db = new DatabaseSync(path);
  db.exec(`
    CREATE TABLE simulator_devices (device_id TEXT PRIMARY KEY, fill_percent INTEGER, mode TEXT, incident_locked INTEGER);
    INSERT INTO simulator_devices VALUES ('a', 31, 'maintenance', 1), ('b', 42, 'active', 0);
  `);
  db.close();
  const store = new EventQueue(path);
  t.after(() => store.close());
  const bootstrap = { mode: 'maintenance', freezeReason: 'waitingForReturo', modeVersion: null, lastModeCommandId: null };
  const a = new DeviceSimulator('a', { bootstrap }, store);
  assert.equal(a.modeState.freezeReason, 'waitingForReturo');
  assert.equal(a.incidentLocked, true);
  assert.equal(a.fillPercent, 31);
  const b = new DeviceSimulator('b', { bootstrap }, store);
  assert.deepEqual(b.modeState, { mode: 'active', freezeReason: null, version: 0, commandId: null });
});
