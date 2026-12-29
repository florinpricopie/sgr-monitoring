import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { lexicographicSortSchema, printSchema } from 'graphql';
import { GetDeviceDetailHandler } from '../../../../src/features/devices/application/get-device-detail/get-device-detail.handler';
import { GetDevicesHandler } from '../../../../src/features/devices/application/get-devices/get-devices.handler';
import { DevicesResolver } from '../../../../src/features/devices/graphql/devices.resolver';
import { GraphqlEndpoint, QueryRoot } from '../../../../src/shared/graphql/graphql.endpoint';
import { schema } from '../../../../src/shared/graphql/schema';
import { devices } from '../../../baseline/expected';
import { startApi } from '../../../support/http';

function startCatalog(t: TestContext, catalog: GetDevicesHandler) {
  const details = new GetDeviceDetailHandler({
    findById: async () => { throw new Error('Unexpected detail read'); },
  });
  return startApi(t, GraphqlEndpoint, new QueryRoot(new DevicesResolver(catalog, details)));
}

test('client schema matches the running catalog schema', () => {
  const file = join(__dirname, '../../../../../schema.graphql');
  assert.equal(readFileSync(file, 'utf8'), printSchema(lexicographicSortSchema(schema)) + '\n');
});

test('named operations, fragments and variables preserve versions beyond GraphQL Int', async t => {
  const version = 2 ** 31;
  const handler = new GetDevicesHandler({ list: async () => [{ ...devices[0], mode: 'active', version }] });
  const request = await startCatalog(t, handler);
  const response = await request('/graphql', 'POST', {
    query: `query Catalog($show: Boolean!) { devicesConnection(first: 1) { nodes { ...Summary latestReading @include(if: $show) { readingId } } } }
            fragment Summary on Device { id version }
            query Other { devicesConnection(first: 1) { nodes { latitude } } }`,
    operationName: 'Catalog', variables: { show: true },
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { data: { devicesConnection: { nodes: [{ id: 'sgr-01', version, latestReading: null }] } } });
});

test('invalid or expensive requests fail before reading the catalog', async t => {
  const list = t.mock.fn(async () => []);
  const request = await startCatalog(t, new GetDevicesHandler({ list }));
  for (const [query, message] of [
    ['{ devicesConnection(first: 1) { nodes { ownerEmail } } }', /Cannot query field/],
    ['{ devicesConnection(first: 1) { nodes { unknown } } }', /Cannot query field/],
    ['{ devices { id } }', /Cannot query field "devices" on type "Query"/],
    ['{ devicesConnection(first: 1) {', /Syntax Error/],
    ['{ __schema { types { fields { type { name } } } } }', /depth or cost/],
    [`{ ${['a', 'b', 'c', 'd'].map(alias => alias + ': devicesConnection(first: 1) { nodes { id } }').join(' ')} }`, /depth or cost/],
    ['{ devicesConnection(first: 1) { nodes { ...A ...A } } } fragment A on Device { ' + 'id '.repeat(25) + '}', /depth or cost/],
    ['{ devicesConnection(first: 1) { nodes { ' + 'id '.repeat(501) + ' } } }', /tokens/],
  ] as const) {
    const response = await request('/graphql', 'POST', { query });
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const result = await response.json() as { errors: { message: string }[] };
    assert.match(result.errors[0].message, message);
  }
  assert.equal(list.mock.callCount(), 0);
});

test('resolver failures do not expose database details', async t => {
  const handler = new GetDevicesHandler({ list: async () => { throw Error('private database details'); } });
  const request = await startCatalog(t, handler);
  const response = await request('/graphql', 'POST', { query: '{ devicesConnection(first: 1) { nodes { id } } }' });
  assert.deepEqual(await response.json(), {
    data: null, errors: [{ message: 'Unable to resolve field', path: ['devicesConnection'] }],
  });
});

test('invalid pages and excessive page costs fail before accessing the repository', async t => {
  const list = t.mock.fn(async () => []);
  const request = await startCatalog(t, new GetDevicesHandler({ list }));
  for (const variables of [
    { first: 0 }, { first: -1 }, { first: 101 }, { first: 1, after: '' },
    { first: 1, after: 'bogus' }, { first: 1, after: Buffer.from('device:v1:bad\0id').toString('base64url') },
  ]) {
    const response = await request('/graphql', 'POST', {
      query: 'query($first: Int!, $after: String) { page: devicesConnection(first: $first, after: $after) { nodes { id } } }',
      variables,
    });
    const result = await response.json();
    assert.equal(result.errors[0].extensions.code, 'INVALID_CATALOG_PAGE');
    assert.deepEqual(result.errors[0].path, ['page']);
  }
  const response = await request('/graphql', 'POST', {
    query: `{ devicesConnection(first: 100) { edges { node { notifications {
      ${Array.from({ length: 20 }, (_, i) => 'm' + i + ': subject').join(' ')}
    } } } } }`,
  });
  assert.equal((await response.json()).errors[0].extensions.code, 'CATALOG_COST_LIMIT');
  assert.equal(list.mock.callCount(), 0);
});
