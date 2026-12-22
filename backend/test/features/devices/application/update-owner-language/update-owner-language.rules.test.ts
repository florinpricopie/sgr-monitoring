import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UpdateOwnerLanguageRules } from '../../../../../src/features/devices/application/update-owner-language/update-owner-language.rules';

test('only exact Romanian and English language codes are supported', () => {
  for (const language of ['ro', 'en']) assert.ok(UpdateOwnerLanguageRules.isSupported(language));
  for (const language of ['RO', ' en', 'fr', '', null, undefined, ['ro'], { language: 'ro' }]) {
    assert.equal(UpdateOwnerLanguageRules.isSupported(language), false);
  }
});
