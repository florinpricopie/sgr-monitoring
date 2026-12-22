import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { EventTypeId } from './event-types.js';

// Tag new values so replay preserves arbitrary legacy messages in the same SQLite column.
const codePrefix = 'reasonCode:';

export class EventQueue {
  #database;
  #insert;
  #heads;
  #removeHead;
  #readDeviceState;
  #writeDeviceState;
  #readCommandResult;
  #insertCommandResult;

  constructor(path) {
    mkdirSync(dirname(path), { recursive: true });
    this.#database = new DatabaseSync(path);
    this.#initialize();
    this.#insert = this.#database.prepare(`
      INSERT INTO event_queue (device_id, event_id, type_id, occurred_at) VALUES (?, ?, ?, ?)
    `);
    this.#heads = this.#database.prepare(`
      SELECT device_id AS deviceId, event_id AS eventId, type_id AS typeId, occurred_at AS occurredAt
      FROM event_queue
      WHERE sequence IN (SELECT MIN(sequence) FROM event_queue GROUP BY device_id)
      ORDER BY sequence
    `);
    this.#removeHead = this.#database.prepare(`
      DELETE FROM event_queue
      WHERE device_id = ? AND event_id = ? AND sequence = (
        SELECT MIN(sequence) FROM event_queue WHERE device_id = ?
      )
    `);
    this.#readDeviceState = this.#database.prepare(`
      SELECT fill_percent AS fillPercent, mode, incident_locked AS incidentLocked,
             freeze_reason AS freezeReason, mode_version AS modeVersion, last_mode_command_id AS lastModeCommandId
      FROM simulator_devices WHERE device_id = ?
    `);
    this.#writeDeviceState = this.#database.prepare(`
      INSERT INTO simulator_devices (device_id, fill_percent, mode, incident_locked,
                                     freeze_reason, mode_version, last_mode_command_id)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (device_id) DO UPDATE SET
        fill_percent = excluded.fill_percent, mode = excluded.mode, incident_locked = excluded.incident_locked,
        freeze_reason = excluded.freeze_reason, mode_version = excluded.mode_version,
        last_mode_command_id = excluded.last_mode_command_id
    `);
    this.#readCommandResult = this.#database.prepare(`
      SELECT command_id AS commandId, status, reason, mode_state AS modeState
      FROM simulator_command_results WHERE device_id = ? AND command_id = ?
    `);
    this.#insertCommandResult = this.#database.prepare(`
      INSERT INTO simulator_command_results (device_id, command_id, status, reason, mode_state)
      VALUES (?, ?, ?, ?, ?)
    `);
  }

  #initialize() {
    try {
      this.#database.exec('BEGIN IMMEDIATE');
      const hasLegacyType = this.#database.prepare('PRAGMA table_info(event_queue)').all()
        .some(({ name }) => name === 'type');
      if (hasLegacyType) this.#database.exec('ALTER TABLE event_queue RENAME TO legacy_event_queue');

      this.#database.exec(`
        CREATE TABLE IF NOT EXISTS event_queue (
          sequence INTEGER PRIMARY KEY,
          device_id TEXT NOT NULL,
          event_id TEXT NOT NULL,
          type_id INTEGER NOT NULL,
          occurred_at TEXT NOT NULL,
          UNIQUE (device_id, event_id)
        );
      `);

      if (hasLegacyType) {
        this.#database.prepare(`
          INSERT INTO event_queue (sequence, device_id, event_id, type_id, occurred_at)
          SELECT sequence, device_id, event_id, CASE type WHEN 'containerEmptied' THEN ? END, occurred_at
          FROM legacy_event_queue
        `).run(EventTypeId.ContainerEmptied);
        this.#database.exec('DROP TABLE legacy_event_queue');
      }

      this.#database.exec(`
        CREATE INDEX IF NOT EXISTS event_queue_device_order ON event_queue (device_id, sequence);

        CREATE TABLE IF NOT EXISTS simulator_devices (
          device_id TEXT PRIMARY KEY NOT NULL,
          fill_percent INTEGER NOT NULL CHECK (fill_percent BETWEEN 0 AND 100),
          mode TEXT NOT NULL CHECK (mode IN ('active', 'maintenance')),
          incident_locked INTEGER NOT NULL CHECK (incident_locked IN (0, 1))
        );

        CREATE TABLE IF NOT EXISTS simulator_command_results (
          device_id TEXT NOT NULL,
          command_id TEXT NOT NULL,
          status TEXT NOT NULL CHECK (status IN ('applied', 'failed')),
          reason TEXT,
          CHECK ((status = 'failed') = (reason IS NOT NULL)),
          PRIMARY KEY (device_id, command_id)
        );
      `);
      // NULL distinguishes a pre-versioning device from a bootstrapped version zero.
      const columns = this.#database.prepare('PRAGMA table_info(simulator_devices)').all();
      if (!columns.some(column => column.name === 'mode_version')) {
        this.#database.exec(`
          ALTER TABLE simulator_devices ADD COLUMN freeze_reason TEXT;
          ALTER TABLE simulator_devices ADD COLUMN mode_version INTEGER;
          ALTER TABLE simulator_devices ADD COLUMN last_mode_command_id TEXT;
          ALTER TABLE simulator_command_results ADD COLUMN mode_state TEXT;
        `);
      }
      this.#database.exec('COMMIT');
    } catch (error) {
      if (this.#database.isTransaction) this.#database.exec('ROLLBACK');
      this.#database.close();
      throw error;
    }
  }

  enqueue({ deviceId, eventId, typeId, occurredAt }) {
    this.#insert.run(deviceId, eventId, typeId, occurredAt);
  }

  readDeviceState(deviceId) {
    const state = this.#readDeviceState.get(deviceId);
    return state && { ...state, incidentLocked: state.incidentLocked === 1 };
  }

  readCommandResult(deviceId, commandId) {
    const result = this.#readCommandResult.get(deviceId, commandId);
    if (!result) return undefined;

    const { reason, modeState, ...ack } = result;
    if (modeState) return { ...ack, modeState: JSON.parse(modeState) };
    if (reason === null) return ack;
    return reason.startsWith(codePrefix)
      ? { ...ack, reasonCode: reason.slice(codePrefix.length) }
      : { ...ack, reason };
  }

  recordTransition(deviceId, { state, eventTypeId, commandResult }) {
    this.#database.exec('BEGIN IMMEDIATE');
    try {
      if (state) {
        this.#writeDeviceState.run(deviceId, state.fillPercent, state.mode, Number(state.incidentLocked),
          state.freezeReason, state.modeVersion, state.lastModeCommandId);
      }
      if (eventTypeId !== undefined) {
        this.enqueue({ deviceId, eventId: randomUUID(), typeId: eventTypeId, occurredAt: new Date().toISOString() });
      }
      if (commandResult) {
        const { commandId, status, reasonCode, reason } = commandResult;
        this.#insertCommandResult.run(deviceId, commandId, status, reasonCode ? codePrefix + reasonCode : reason ?? null,
          commandResult.modeState ? JSON.stringify(commandResult.modeState) : null);
      }
      this.#database.exec('COMMIT');
    } catch (error) {
      if (this.#database.isTransaction) this.#database.exec('ROLLBACK');
      throw error;
    }
  }

  heads() {
    return this.#heads.all();
  }

  acknowledge(deviceId, eventId) {
    return this.#removeHead.run(deviceId, eventId, deviceId).changes > 0;
  }

  close() {
    this.#database.close();
  }
}
