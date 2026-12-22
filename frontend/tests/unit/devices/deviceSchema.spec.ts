import { expect, test } from 'vitest';
import { detailSchema, deviceSchema } from '../../../src/features/devices/model/deviceSchema';
import { createDetail, createDevice, createReading } from '../../support/devices';
import { createCommand } from '../../support/commands';

test.each([
  { id: '' }, { version: -1 }, { version: 1.5 }, { latitude: 91 }, { longitude: -181 },
  { mode: 'offline' }, { freezeReason: 'unknown' },
  { latestReading: createReading({ measuredAt: 'yesterday' }) },
  { latestReading: { ...createReading(), incidentLocked: 'false' } },
])('rejects invalid snapshot %j', patch => {
  expect(deviceSchema.safeParse({ ...createDevice(), ...patch }).success).toBe(false);
});

test('accepts a detail response as a summary without exposing operator fields', () => {
  const device = createDevice({ latestReading: createReading() });
  const detail = createDetail({ ...device, latestCommand: createCommand() });
  expect(detailSchema.parse(detail)).toEqual(detail);
  expect(deviceSchema.parse(detail)).toEqual(device);
});

test.each([
  { latestCommand: createCommand({ commandId: 'broken' }) },
  { latestCommand: createCommand({ expiresAt: 'invalid' }) },
  { events: [{ eventId: '1' }] }, { notifications: null },
])('rejects malformed detail %j', patch => {
  expect(detailSchema.safeParse({ ...createDetail(), ...patch }).success).toBe(false);
});
