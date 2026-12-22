import { expect, test } from 'vitest';
import { getDeviceStatus } from '../../../src/features/devices/model/deviceStatus';
import { createDevice, createReading } from '../../support/devices';

test.each([
  { fillPercent: 0, full: false },
  { fillPercent: 95, full: false },
  { fillPercent: 95.01, full: true },
  { fillPercent: 100, full: true },
])('acceptance at $fillPercent percent', ({ fillPercent, full }) => {
  const device = createDevice({ latestReading: createReading({ fillPercent }) });
  expect(getDeviceStatus(device)).toEqual({ isFull: full, isAccepting: !full, isIncidentLocked: false });
});

test.each([
  createDevice(),
  createDevice({ mode: 'maintenance', latestReading: createReading() }),
  createDevice({ latestReading: createReading({ incidentLocked: true }) }),
])('missing readings, maintenance and incidents each stop collection (%#)', device => {
  expect(getDeviceStatus(device).isAccepting).toBe(false);
});
