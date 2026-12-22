import type { Device, DeviceDetail, DeviceReading } from '../../src/features/devices';

export function createReading(overrides: Partial<DeviceReading> = {}): DeviceReading {
  return {
    readingId: 'reading-1', fillPercent: 50, measuredAt: '2026-01-15T10:00:00Z',
    incidentLocked: false, ...overrides,
  };
}

export function createDevice(overrides: Partial<Device> = {}): Device {
  return {
    id: 'sgr-01', version: 0, locationName: 'Punctul de returnare Mănăștur',
    latitude: 46.76, longitude: 23.55, mode: 'active', modeName: 'Activ',
    freezeReason: null, latestReading: null, ...overrides,
  };
}

export function createDetail(overrides: Partial<DeviceDetail> = {}): DeviceDetail {
  return { ...createDevice(), latestCommand: null, events: [], notifications: [], ...overrides };
}
