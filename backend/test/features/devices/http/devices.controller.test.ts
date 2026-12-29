import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startDevicesApi } from './devices-api.fixture';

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
