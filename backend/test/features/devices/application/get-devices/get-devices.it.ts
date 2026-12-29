import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarySelection } from '../../../../support/persistence';
import { devicesFixture } from '../devices.fixture';

test('catalog lists devices in ID order without exposing owner data or incident histories', async t => {
  const { catalog, recordIncidents } = await devicesFixture(t);
  await recordIncidents('sgr-03', 1);

  const summaries = await catalog.execute(summarySelection, { limit: 3 });

  assert.deepEqual(summaries.map(device => device.id), ['sgr-01', 'sgr-02', 'sgr-03']);
  for (const summary of summaries) {
    for (const field of ['ownerEmail', 'ownerLanguage', 'notifications', 'latestCommand', 'events']) {
      assert.ok(!(field in summary), field);
    }
  }
});
