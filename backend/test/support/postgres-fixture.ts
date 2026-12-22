import type { TestContext } from 'node:test';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { Pool } from 'pg';
import { DatabaseService } from '../../src/infrastructure/database/database.service';

const exec = promisify(execFile);

function createDatabaseService(connectionString: string) {
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = connectionString;
  try {
    return new DatabaseService();
  } finally {
    if (previous === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous;
  }
}

async function waitForPostgres(admin: Pool) {
  const deadline = Date.now() + 30_000;
  while (true) {
    try {
      await admin.query('SELECT 1');
      return;
    } catch (error) {
      if (Date.now() >= deadline) {
        throw new Error('Timed out waiting for the PostgreSQL test container', { cause: error });
      }
      await delay(250);
    }
  }
}

async function startPostgresFixture() {
  const name = `sgr-test-postgres-${randomUUID()}`;
  await exec('docker', [
    'run', '--detach', '--rm', '--name', name, '--publish', '127.0.0.1::5432',
    '--env', 'POSTGRES_USER=sgr', '--env', 'POSTGRES_PASSWORD=sgr_test',
    'postgres:17-alpine',
  ]);

  let admin: Pool;
  async function stop() {
    try {
      await admin?.end();
    } finally {
      await exec('docker', ['rm', '--force', name]);
    }
  }

  try {
    const { stdout } = await exec('docker', ['port', name, '5432/tcp']);
    const server = stdout.trim();
    const url = new URL(`postgresql://sgr:sgr_test@${server}/postgres?sslmode=disable&sslnegotiation=postgres`);
    admin = new Pool({ connectionString: url.href, connectionTimeoutMillis: 1_000 });
    await waitForPostgres(admin);

    async function createDatabaseUrl() {
      const databaseName = `test_${randomUUID().replaceAll('-', '')}`;
      await admin.query(`CREATE DATABASE ${databaseName}`);
      const databaseUrl = new URL(url);
      databaseUrl.pathname = `/${databaseName}`;
      return databaseUrl.href;
    }

    return {
      createDatabaseUrl,
      container: name,
      async createDatabase(t: TestContext) {
        const database = createDatabaseService(await createDatabaseUrl());
        t.after(() => database.onApplicationShutdown());
        await database.onModuleInit();
        return database;
      },
      stop,
    };
  } catch (error) {
    await stop();
    throw error;
  }
}

export { startPostgresFixture, createDatabaseService };
