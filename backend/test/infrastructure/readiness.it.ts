import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ReadinessHandler } from '../../src/shared/application/readiness.handler';
import { ReadinessController } from '../../src/shared/http/readiness.controller';
import { startApi } from '../support/http';
import { createDatabase } from '../support/persistence';

test('readiness requires a working database and the bootstrap schema', async t => {
  const database = await createDatabase(t);
  const request = await startApi(t, ReadinessController, new ReadinessHandler(database));
  const healthy = await request('/ready');
  assert.equal(healthy.status, 200);
  assert.equal(healthy.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await healthy.json(), { ready: true });
  await database.query('ALTER TABLE devices RENAME COLUMN mode_version TO missing_version');
  const unavailable = await request('/ready');
  assert.equal(unavailable.status, 503);
  assert.doesNotMatch(await unavailable.text(), /mode_version|SELECT|devices/);
  await database.query('ALTER TABLE devices RENAME COLUMN missing_version TO mode_version');
  assert.equal((await request('/ready')).status, 200);
});
