import { expect, test } from 'vitest';
import { detailSchema, deviceSchema, summaryFrameSchema } from '../../../src/features/devices/model/deviceSchema';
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

test('validates catalog and detail as independent projections', () => {
  const device = createDevice({ latestReading: createReading() });
  const detail = createDetail({ latestReading: { fillPercent: 50, incidentLocked: false }, latestCommand: createCommand() });
  expect(detailSchema.parse(detail)).toEqual(detail);
  expect(deviceSchema.parse(device)).toEqual(device);
  expect(deviceSchema.safeParse(detail).success).toBe(false);
  expect(detailSchema.parse({ ...detail, ...device })).toEqual(detail);
});

test.each([
  { latestCommand: createCommand({ commandId: 'broken' }) },
  { latestCommand: createCommand({ expiresAt: 'invalid' }) },
  { events: [{ eventId: '1' }] }, { notifications: null },
])('rejects malformed detail %j', patch => {
  expect(detailSchema.safeParse({ ...createDetail(), ...patch }).success).toBe(false);
});

test('validates the full socket reading and keeps only catalog fields', () => {
  const reading = createReading();
  const device = createDevice({ latestReading: reading });
  const frame = { ...device, modeName: 'Activ' };
  expect(summaryFrameSchema.safeParse(frame).success).toBe(false);
  expect(summaryFrameSchema.parse({ ...frame, latestReading: { ...reading, readingId: 'r' } })).toEqual(device);
});
