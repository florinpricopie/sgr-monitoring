import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RecordDeviceEventRules } from '../../../../../src/features/events/application/record/record-device-event.rules';

const target = {
  eventCode: 'suspectedTampering', ownerEmail: 'owner@example.test',
  ownerLanguage: 'en' as const, location: 'Gheorgheni',
};

test('only suspected tampering with an owner address has a recipient', () => {
  assert.equal(RecordDeviceEventRules.notificationRecipient(target), target.ownerEmail);
  assert.equal(RecordDeviceEventRules.notificationRecipient({ ...target, ownerEmail: null }), null);
  for (const eventCode of ['containerFull', 'containerEmptied', 'newType']) {
    assert.equal(RecordDeviceEventRules.notificationRecipient({ ...target, eventCode }), null);
  }
});
