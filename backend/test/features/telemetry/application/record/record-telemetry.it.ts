import assert from 'node:assert/strict';
import { test } from 'node:test';
import { telemetryFixture } from '../telemetry.fixture';
import { changes, summarySelection } from '../../../../support/persistence';

test('stores a reading once and selects the latest by measurement time', async (t) => {
  const { database, recorder, devices } = await telemetryFixture(t);
  const latest = {
    deviceId: 'sgr-01',
    readingId: 'c70a442b-1c9a-4905-b969-4415dea55e41',
    fillPercent: 96.5,
    measuredAt: '2026-01-15T12:00:10.000Z',
    incidentLocked: true,
  };

  await recorder.execute(latest);
  await recorder.execute({ ...latest, fillPercent: 10 });
  await recorder.execute({
    ...latest,
    readingId: '802bf8db-27b0-4b3b-b53f-d8bd810cce29',
    fillPercent: 50,
    measuredAt: '2026-01-15T12:00:05.000Z',
    incidentLocked: false,
  });

  await recorder.execute({ ...latest, deviceId: 'unknown' });
  assert.deepEqual(await changes(database), [
    'sgr-01:summary', 'sgr-01:summary',
  ]);
  const history = await database.query('SELECT reading_id FROM telemetry_readings WHERE device_id = $1', ['sgr-01']);
  assert.equal(history.rowCount, 2);
  const summaries = await devices.list(summarySelection, { limit: 3 });
  assert.deepEqual(summaries.find(({ id }) => id === 'sgr-01')?.latestReading, {
    readingId: latest.readingId,
    fillPercent: latest.fillPercent,
    measuredAt: latest.measuredAt,
    incidentLocked: latest.incidentLocked,
  });
  assert.equal(summaries.find(({ id }) => id === 'sgr-02')?.latestReading, null);
});

test('concurrent telemetry assigns unique versions and keeps the newest measurement', async t => {
  const { database, recorder, devices } = await telemetryFixture(t);
  await Promise.all([1, 3, 2].map(n => recorder.execute({
    deviceId: 'sgr-01', readingId: 'r' + n, fillPercent: n, incidentLocked: false,
    measuredAt: new Date(1700000000000 + n * 1000).toISOString(),
  })));
  const { rows } = await database.query(`
    SELECT summary FROM device_change_outbox WHERE summary IS NOT NULL ORDER BY summary->'version'
  `);
  assert.deepEqual(rows.map(row => row.summary.version), [1, 2, 3]);
  const [latest] = await devices.list(summarySelection, { limit: 3 });
  assert.deepEqual(rows[2].summary, latest);
  assert.equal(latest.latestReading?.readingId, 'r3');
});
