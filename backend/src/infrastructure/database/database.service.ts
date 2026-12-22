import { Injectable, Logger, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { Pool } from 'pg';
import type { PoolClient, QueryResult, QueryResultRow } from 'pg';
import { createDevices } from './migrations/001-create-devices';
import { createDeviceModes } from './migrations/002-create-device-modes';
import { createTelemetryReadings } from './migrations/003-create-telemetry-readings';
import { createDeviceCommands } from './migrations/004-create-device-commands';
import { createDeviceEvents } from './migrations/005-create-device-events';
import { createDeviceEventTypes } from './migrations/006-create-device-event-types';
import { addDeviceOperatingScenarios } from './migrations/007-add-device-operating-scenarios';
import { addExpiredCommandStatus } from './migrations/008-add-expired-command-status';
import { indexDeviceDetail } from './migrations/009-index-device-detail';
import { createDeviceChangeOutbox } from './migrations/010-device-change-outbox';
import { addDeviceChangeTypes } from './migrations/011-device-change-types';
import { versionDeviceSummary } from './migrations/012-version-device-summary';
import { singleDeviceChange } from './migrations/013-single-device-change';
import { notificationLanguages } from './migrations/014-notification-languages';
import { reportedMode } from './migrations/015-reported-mode';
import { seedDemoDevices } from './seed-demo-devices';

const migrations = [
  createDevices,
  createDeviceModes,
  createTelemetryReadings,
  createDeviceCommands,
  createDeviceEvents,
  createDeviceEventTypes,
  addDeviceOperatingScenarios,
  addExpiredCommandStatus,
  indexDeviceDetail,
  createDeviceChangeOutbox,
  addDeviceChangeTypes,
  versionDeviceSummary,
  singleDeviceChange,
  notificationLanguages,
  reportedMode,
];

@Injectable()
export class DatabaseService implements OnModuleInit, OnApplicationShutdown {
  private readonly pool: Pool;

  constructor() {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL is required');
    }

    this.pool = new Pool({ connectionString, connectionTimeoutMillis: 5_000 });
    const logger = new Logger(DatabaseService.name);
    this.pool.on('error', (error) => {
      logger.error('An idle PostgreSQL connection failed', error.stack);
    });
  }

  query<Row extends QueryResultRow>(sql: string, values?: unknown[]): Promise<QueryResult<Row>> {
    return this.pool.query<Row>(sql, values);
  }

  async transaction<Result>(run: (client: PoolClient) => Promise<Result>): Promise<Result> {
    const client = await this.pool.connect();
    let committed = false;

    try {
      await client.query('BEGIN');
      const result = await run(client);
      await client.query('COMMIT');
      committed = true;
      return result;
    } finally {
      // Discard a failed connection so PostgreSQL rolls back the open transaction.
      client.release(!committed);
    }
  }

  async onModuleInit(): Promise<void> {
    await this.transaction(async (client) => {
      await client.query("SELECT pg_advisory_xact_lock(hashtext('sgr-monitoring-poc:migrations'))");
      await client.query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          version text PRIMARY KEY
        )
      `);

      const { rows } = await client.query<{ version: string }>('SELECT version FROM schema_migrations');
      const applied = new Set(rows.map(({ version }) => version));

      for (const migration of migrations) {
        if (applied.has(migration.version)) continue;

        await client.query(migration.sql);
        await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [migration.version]);
      }

      await client.query(seedDemoDevices);
    });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
