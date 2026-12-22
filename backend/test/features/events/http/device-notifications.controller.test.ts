import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GetNotificationsHandler } from '../../../../src/features/events/application/get-notifications/get-notifications.handler';
import { DeviceNotificationsController } from '../../../../src/features/events/http/device-notifications.controller';
import { startApi } from '../../../support/http';

test('GET returns the notification inbox without allowing cached copies', async t => {
  const notification = {
    deviceId: 'sgr-03', eventId: 'incident-1', occurredAt: '2026-01-15T12:00:00.000Z',
    recipient: 'owner@example.test', subject: 'Incident', body: 'Door opened',
    language: 'en' as const, translation: null,
  };
  const inbox = new GetNotificationsHandler({ list: async () => [notification] });
  const request = await startApi(t, DeviceNotificationsController, inbox);

  const response = await request('/devices/notifications');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), [notification]);
});
