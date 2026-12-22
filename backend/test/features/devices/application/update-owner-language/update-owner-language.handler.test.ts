import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UpdateOwnerLanguageHandler } from '../../../../../src/features/devices/application/update-owner-language/update-owner-language.handler';

test('invalid input never reaches storage', async () => {
  const handler = new UpdateOwnerLanguageHandler({
    async setOwnerLanguage() { assert.fail('Unexpected write'); },
  });
  assert.equal((await handler.execute({ deviceId: 'sgr-01', language: 'fr' })).kind, 'invalid-language');
  assert.equal((await handler.execute({ deviceId: 'bad\0id', language: 'ro' })).kind, 'device-not-found');
});
