import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CommandTransactions } from '../../src/infrastructure/database/command-transactions';
import { CreateCommandHandler } from '../../src/features/commands/application/create/create-command.handler';
import { PostgresCommandRepository } from '../../src/features/commands/infrastructure/postgres-command.repository';
import { PostgresOwnerLanguageWriter } from '../../src/features/devices/infrastructure/postgres-owner-language.writer';
import { created, createDatabase, getDetail, finalize, outbox, changes, moveDeadlineToNow } from '../support/persistence';

test('upgrading backfills old pending commands and preserves commands already finalized', async (t) => {
  const database = await createDatabase(t);
  const repository = new PostgresCommandRepository(database, new CommandTransactions(outbox(database)));
  const creator = new CreateCommandHandler(repository, { publish: async () => {} });
  const request = { type: 'setMode', mode: 'maintenance' };

  await database.query(`
    DELETE FROM schema_migrations WHERE version = '008-add-expired-command-status';
    DELETE FROM command_statuses WHERE code = 'expired';
  `);

  const pending = created(await creator.execute({ deviceId: 'sgr-01', request }));
  const failed = created(await creator.execute({ deviceId: 'sgr-02', request }));
  await finalize(repository, {
    deviceId: failed.deviceId, commandId: failed.commandId, status: 'failed', reason: 'Rejected',
  }, new Date(failed.expiresAt.getTime() - 1));
  assert.deepEqual(await changes(database), [
    'sgr-01:detail', 'sgr-02:detail', 'sgr-02:detail',
  ]);
  await moveDeadlineToNow(database, pending.commandId);
  await moveDeadlineToNow(database, failed.commandId);

  await database.onModuleInit();

  const { rows } = await database.query(`
    SELECT command_statuses.code AS status
    FROM device_commands JOIN command_statuses ON command_statuses.id = device_commands.status_id
    WHERE device_commands.id = $1
  `, [pending.commandId]);
  assert.deepEqual(rows, [{ status: 'expired' }]);
  const finalized = await repository.find(failed.deviceId, failed.commandId);
  assert.equal(finalized?.status, 'failed');
  assert.equal(finalized?.failureReason, 'Rejected');
});

test('migration preserves a pending invalidation for both views with separate IDs', async t => {
  const database = await createDatabase(t);
  await database.query(`
    DELETE FROM schema_migrations WHERE version IN ('011-device-change-types', '012-version-device-summary', '013-single-device-change');
    DROP VIEW device_summaries;
    ALTER TABLE devices DROP COLUMN summary_version;
    ALTER TABLE device_change_outbox DROP COLUMN summary;
  `);
  const { rows: [old] } = await database.query(
    "INSERT INTO device_change_outbox (device_id) VALUES ('sgr-01') RETURNING id",
  );
  await database.onModuleInit();
  await database.onModuleInit();
  assert.deepEqual(await changes(database), ['sgr-01:detail', 'sgr-01:summary']);
  const { rows } = await database.query('SELECT id, summary FROM device_change_outbox ORDER BY summary NULLS FIRST');
  assert.equal(rows[0].id, old.id);
  assert.notEqual(rows[1].id, old.id);
  assert.equal(rows[0].summary, null);
  assert.equal(rows[1].summary.version, 0);
  assert.equal(rows[1].summary.id, 'sgr-01');
});

test('migration preserves historical email text and defaults owners to Romanian', async t => {
  const database = await createDatabase(t);
  await database.query(`
    ALTER TABLE devices DROP COLUMN owner_language;
    ALTER TABLE simulated_device_emails DROP COLUMN language, DROP COLUMN translation;
    DELETE FROM schema_migrations WHERE version = '014-notification-languages';
    WITH historical AS (
      INSERT INTO device_events (device_id, event_id, type_id, occurred_at)
      VALUES ('sgr-03', gen_random_uuid(), 3, now()) RETURNING *
    )
    INSERT INTO simulated_device_emails (device_id, event_id, recipient, occurred_at, subject, body)
    SELECT device_id, event_id, 'old@example.test', occurred_at, 'Titlu vechi', 'Mesaj vechi' FROM historical
  `);
  await database.onModuleInit();
  const detail = await getDetail(database, 'sgr-03');
  assert.equal(detail.ownerLanguage, 'ro');
  assert.ok(detail.notifications);
  const [email] = detail.notifications;
  assert.equal(email.language, 'ro');
  assert.equal(email.translation, null);
  assert.equal(email.subject, 'Titlu vechi');
  assert.equal(email.body, 'Mesaj vechi');
  const writer = new PostgresOwnerLanguageWriter(outbox(database));
  await writer.setOwnerLanguage('sgr-03', 'en');
  await writer.setOwnerLanguage('sgr-03', 'en');
  await database.onModuleInit();
  assert.equal((await getDetail(database, 'sgr-03')).ownerLanguage, 'en');
  assert.deepEqual(await changes(database), ['sgr-03:detail']);
});
