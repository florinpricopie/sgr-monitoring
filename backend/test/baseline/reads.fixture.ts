import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import { createDatabase, outbox } from '../support/persistence';
import { startApi } from '../support/http';
import { CommandTransactions } from '../../src/infrastructure/database/command-transactions';
import { GetCommandStatusHandler } from '../../src/features/commands/application/get-status/get-command-status.handler';
import { PostgresCommandRepository } from '../../src/features/commands/infrastructure/postgres-command.repository';
import { DevicesResolver } from '../../src/features/devices/graphql/devices.resolver';
import { GraphqlEndpoint } from '../../src/shared/graphql/graphql.endpoint';
import { createQueryRoot } from '../../src/app.module';
import { CommandResolver } from '../../src/features/commands/graphql/command.resolver';
import { NotificationsResolver } from '../../src/features/events/graphql/notifications.resolver';
import { GetDevicesHandler } from '../../src/features/devices/application/get-devices/get-devices.handler';
import { GetDeviceDetailHandler } from '../../src/features/devices/application/get-device-detail/get-device-detail.handler';
import { PostgresDeviceRepository } from '../../src/features/devices/infrastructure/postgres-device.repository';
import { GetNotificationsHandler } from '../../src/features/events/application/get-notifications/get-notifications.handler';
import { PostgresNotificationRepository } from '../../src/features/events/infrastructure/postgres-notification.repository';

export async function seedReads(t: TestContext) {
  const db = await createDatabase(t);
  await db.query(`
    INSERT INTO telemetry_readings (device_id, reading_id, fill_percent, measured_at, incident_locked)
    VALUES ('sgr-02', 'full', 100, '2026-01-01T10:00:00Z', false),
           ('sgr-03', 'door', 42, '2026-01-01T10:00:00Z', true);

    INSERT INTO device_events (device_id, event_id, type_id, occurred_at)
    VALUES ('sgr-03', '10000000-0000-4000-8000-000000000001', 3, '2026-01-01T10:00:00Z');

    INSERT INTO simulated_device_emails (device_id, event_id, occurred_at, recipient, subject, body, translation)
    SELECT device_id, event_id, occurred_at, 'sgr-03@example.test', 'Alertă', 'Ușa este deschisă.',
           '{"language":"en","subject":"Alert","body":"The door is open."}'::jsonb
    FROM device_events;

    INSERT INTO device_commands (id, device_id, command_type, status_id, created_at, expires_at, failure_reason)
    SELECT ('20000000-0000-4000-8000-00000000000' || id)::uuid, 'sgr-03', 'replaceBag', id,
           started, started + interval '10 seconds', CASE WHEN id = 3 THEN 'FILL_THRESHOLD_NOT_REACHED' END
    FROM (VALUES (1, timestamptz '2099-01-01T10:00:00Z'), (2, '2026-01-01T09:00:00Z'),
                 (3, '2026-01-01T09:01:00Z'), (4, '2026-01-01T09:02:00Z')) AS fixture(id, started);
  `);
  return db;
}

export async function startSeededApi(t: TestContext) {
  return startReadApi(t, await seedReads(t));
}

export function startReadApi(t: TestContext, db: Awaited<ReturnType<typeof seedReads>>) {
  const commands = new PostgresCommandRepository(db, new CommandTransactions(outbox(db)));
  const repository = new PostgresDeviceRepository(db);
  const catalog = new GetDevicesHandler(repository);
  const details = new GetDeviceDetailHandler(repository);
  const status = new GetCommandStatusHandler(commands);
  const inbox = new GetNotificationsHandler(new PostgresNotificationRepository(db));
  const root = createQueryRoot(new DevicesResolver(catalog, details),
    new CommandResolver(status), new NotificationsResolver(inbox));
  return startApi(t, GraphqlEndpoint, root);
}

export async function graphqlFixture(t: TestContext) {
  const db = await seedReads(t);
  const request = await startReadApi(t, db);
  async function read(query: string, variables = {}) {
    const response = await request('/graphql', 'POST', { query, variables });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return await response.json();
  }
  return { db, read };
}
