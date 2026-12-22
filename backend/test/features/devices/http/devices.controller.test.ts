import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startDevicesApi } from './devices-api.fixture';

test('GET returns a summary in the catalog and private, uncached detail for the same device', async t => {
  const request = await startDevicesApi(t);
  const catalog = await request('/devices');
  assert.equal(catalog.status, 200);
  const [summary] = await catalog.json();
  assert.equal(summary.id, 'sgr-01');
  assert.ok(!('ownerLanguage' in summary));

  const detail = await request('/devices/sgr-01');
  assert.equal(detail.status, 200);
  assert.equal(detail.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await detail.json(), {
    ...summary, ownerLanguage: 'ro', modeVersion: null, lastModeCommandId: null,
    latestCommand: null, events: [], notifications: [],
  });
});

test('GET treats missing and malformed device identifiers as unknown devices', async t => {
  const request = await startDevicesApi(t);
  for (const id of ['missing', 'bad%00id']) {
    const response = await request('/devices/' + id);
    assert.equal(response.status, 404);
    assert.equal((await response.json()).code, 'DEVICE_NOT_FOUND');
  }
});

test('PUT distinguishes invalid language, missing device and a successful update', async t => {
  const request = await startDevicesApi(t);
  const save = (id: string, body: unknown) => request('/devices/' + id + '/owner-language', 'PUT', body);
  for (const body of [{}, { language: 'fr' }, { language: ['ro'] }]) {
    const invalid = await save('sgr-01', body);
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).code, 'INVALID_OWNER_LANGUAGE');
  }
  const missing = await save('missing', { language: 'en' });
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).code, 'DEVICE_NOT_FOUND');

  const saved = await save('sgr-01', { language: 'en' });
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), { ownerLanguage: 'en' });
});
