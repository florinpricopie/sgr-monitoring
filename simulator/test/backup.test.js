import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backup, DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventQueue } from '../src/event-queue.js';

test('SQLite backup restores queued events, mode and replay state after later writes', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'sgr-backup-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'device.sqlite');
  const copy = join(dir, 'restored.sqlite');
  const modeState = { version: 1, commandId: 'freeze', mode: 'maintenance', freezeReason: null };
  const state = { fillPercent: 70, mode: 'maintenance', freezeReason: null, incidentLocked: false,
    modeVersion: 1, lastModeCommandId: 'freeze' };
  const commandResult = { status: 'applied', commandId: 'freeze', modeState };
  const source = new EventQueue(path);
  source.recordTransition('old', { state, commandResult, eventTypeId: 1 });
  const queued = source.heads();
  assert.equal(queued.length, 1);
  const reader = new DatabaseSync(path, { readOnly: true });
  try { await backup(reader, copy); } finally { reader.close(); }
  assert.ok(source.acknowledge('old', queued[0].eventId));
  source.recordTransition('old', { state: { ...state, fillPercent: 0 } });
  source.close();
  const restored = new EventQueue(copy);
  t.after(() => restored.close());
  assert.deepEqual(restored.heads(), queued);
  assert.deepEqual(restored.readDeviceState('old'), state);
  assert.deepEqual(restored.readCommandResult('old', 'freeze'), commandResult);
  assert.ok(restored.acknowledge('old', queued[0].eventId));
  assert.deepEqual(restored.heads(), []);
});
