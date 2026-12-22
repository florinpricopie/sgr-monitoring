import type { DatabaseService } from '../../src/infrastructure/database/database.service';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { startPostgresFixture, createDatabaseService } from '../support/postgres-fixture';
import { DeviceChangeOutbox } from '../../src/infrastructure/database/device-change-outbox';
import { PostgresTelemetryRepository } from '../../src/features/telemetry/infrastructure/postgres-telemetry.repository';

const dir = join(__dirname, '../../src/infrastructure/database/migrations');
const migrations = readdirSync(join(__dirname, '../../../src/infrastructure/database/migrations'))
  .filter(f => /^\d{3}.*\.ts$/.test(f)).sort().map(f => f.replace(/\.ts$/, '.js'))
  .map(f => Object.values(require(join(dir, f)))[0] as { sql: string; version: string });

async function seed(db: DatabaseService, baseline: number) {
  await db.query('CREATE TABLE schema_migrations (version text PRIMARY KEY)');
  for (const migration of migrations.slice(0, baseline)) {
    await db.query(migration.sql);
    await db.query('INSERT INTO schema_migrations VALUES ($1)', [migration.version]);
  }
  await db.query(`
    INSERT INTO devices (id,location_name,latitude,longitude,mode_id) VALUES ('old','Test',46,23,1);
    INSERT INTO telemetry_readings VALUES ('old','prior',87,now(),true);
    INSERT INTO device_commands (id,device_id,mode_id,status_id,created_at,expires_at)
      SELECT gen_random_uuid(),'old',2,status,now(),now()+interval '10 seconds' FROM (VALUES (1),(2)) AS s(status);
    INSERT INTO device_events (device_id,event_id,occurred_at,type_id) VALUES ('old',gen_random_uuid(),now(),3);
    INSERT INTO simulated_device_emails (device_id,event_id,recipient,subject,body,occurred_at)
      SELECT device_id,event_id,'demo@example.test','Alert','Test',occurred_at FROM device_events;
  `);
  if (baseline >= 10) await db.query(`
    INSERT INTO device_change_outbox (device_id,summary${baseline === 12 ? ',event_type' : ''})
      VALUES ('old','{"version":1}'${baseline === 12 ? ",'device.summary.updated'" : ''});
  `);
}

async function snapshot(db: DatabaseService, baseline: number) {
  const result: Record<string, unknown[]> = {};
  for (const [table, columns] of Object.entries({
    devices: baseline < 12 ? 'id,mode_id' : 'id,mode_id,summary_version', telemetry_readings: '*', device_events: '*',
    device_commands: '*', simulated_device_emails: 'device_id,event_id,subject,body',
    device_change_outbox: 'id,device_id,summary,available_at',
  })) {
    if (baseline < 10 && table === 'device_change_outbox') continue;
    const key = table === 'devices' ? 'id' : 'device_id';
    result[table] = (await db.query(`SELECT ${columns} FROM ${table} WHERE ${key}='old' ORDER BY 1,2`)).rows;
    assert.ok(result[table].length, table);
  }
  return result;
}

for (const baseline of [8, 12, 14]) {
  test(`schema ${baseline}: backup, upgrade, restart, restore and re-upgrade`, async t => {
    const pg = await startPostgresFixture();
    const open = new Set<DatabaseService>();
    function connect(url: string) {
      const db = createDatabaseService(url);
      open.add(db);
      return db;
    }
    t.after(async () => {
      try { await Promise.all([...open].map(db => db.onApplicationShutdown())); }
      finally { await pg.stop(); }
    });
    const url = await pg.createDatabaseUrl();
    const db = connect(url);
    await seed(db, baseline);
    const expected = await snapshot(db, baseline);
    const name = (url: string) => new URL(url).pathname.slice(1);
    const run = (...args: string[]) => execFileSync('docker', ['exec', pg.container, ...args], { timeout: 30000 });
    run('pg_dump', '-U', 'sgr', '-Fc', '-f', '/tmp/before.dump', name(url));
    async function upgrade(database: DatabaseService) {
      await database.onModuleInit();
      assert.deepEqual(await snapshot(database, baseline), expected);
      if (baseline === 8) {
        assert.equal((await database.query('SELECT * FROM device_change_outbox')).rowCount, 0);
        const summary = await database.query("SELECT summary_version FROM devices WHERE id='old'");
        assert.equal(summary.rows[0].summary_version, 0);
      }
      const { rows } = await database.query('SELECT version FROM schema_migrations ORDER BY version');
      assert.deepEqual(rows.map(row => row.version), migrations.map(m => m.version));
      assert.deepEqual((await database.query("SELECT owner_language,mode_version FROM devices WHERE id='old'")).rows,
        [{ owner_language: 'ro', mode_version: null }]);
    }
    if (baseline === 12) {
      // Force migration 015 to fail after 013 and 014 have executed.
      await db.query('ALTER TABLE devices ADD COLUMN mode_version bigint');
      await assert.rejects(db.onModuleInit(), { code: '42701' });
      assert.equal((await db.query('SELECT * FROM schema_migrations')).rowCount, baseline);
      assert.equal((await db.query('SELECT event_type FROM device_change_outbox')).rows[0].event_type,
        'device.summary.updated');
      await db.query('ALTER TABLE devices DROP COLUMN mode_version');
    }
    await upgrade(db);
    await db.onApplicationShutdown();
    open.delete(db);
    const restarted = connect(url);
    await upgrade(restarted);

    // A post-backup command must disappear on rollback, even when the device still reports it.
    const commandId = randomUUID();
    await restarted.query(`INSERT INTO device_commands (id,device_id,mode_id,status_id,created_at,expires_at)
      VALUES ($1,'old',2,2,now(),now()+interval '10 seconds')`, [commandId]);
    await restarted.query("UPDATE devices SET mode_id=2,mode_version=1,last_mode_command_id=$1 WHERE id='old'", [commandId]);
    const rollback = await pg.createDatabaseUrl();
    run('pg_restore', '-U', 'sgr', '--exit-on-error', '-d', name(rollback), '/tmp/before.dump');
    const restored = connect(rollback);
    assert.deepEqual(await snapshot(restored, baseline), expected);
    assert.equal((await restored.query('SELECT * FROM schema_migrations')).rowCount, baseline);
    await upgrade(restored);
    const telemetry = new PostgresTelemetryRepository(new DeviceChangeOutbox(restored, { publish: async () => {} }));
    await telemetry.record({ deviceId: 'old', readingId: 'after', measuredAt: new Date().toISOString(),
      fillPercent: 90, incidentLocked: true, modeState: { version: 1, mode: 'maintenance', freezeReason: null, commandId } });
    assert.equal((await restored.query("SELECT * FROM telemetry_readings WHERE reading_id='after'")).rowCount, 1);
    assert.deepEqual((await restored.query("SELECT mode_id,last_mode_command_id FROM devices WHERE id='old'")).rows,
      [{ mode_id: 1, last_mode_command_id: null }]);
  });
}
