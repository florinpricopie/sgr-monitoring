import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startSeededApi } from '../../../baseline/reads.fixture';
import { devices } from '../../../baseline/expected';

test('GraphQL preserves the complete catalog contract and ID order from PostgreSQL', async t => {
  const request = await startSeededApi(t);
  const response = await request('/graphql', 'POST', {
    query: `query Catalog {
      devicesConnection(first: 100) { nodes {
        id version locationName latitude longitude mode modeName freezeReason
        latestReading { readingId fillPercent measuredAt incidentLocked }
      } }
    }`,
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { data: { devicesConnection: { nodes: devices } } });
});
