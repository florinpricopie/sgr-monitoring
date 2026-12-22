import type { TestContext } from 'node:test';
import { GetDevicesHandler } from '../../../../src/features/devices/application/get-devices/get-devices.handler';
import { GetDeviceDetailHandler } from '../../../../src/features/devices/application/get-device-detail/get-device-detail.handler';
import { UpdateOwnerLanguageHandler } from '../../../../src/features/devices/application/update-owner-language/update-owner-language.handler';
import { DevicesController } from '../../../../src/features/devices/http/devices.controller';
import { startApi } from '../../../support/http';

export function startDevicesApi(t: TestContext) {
  const device = {
    id: 'sgr-01', version: 0, locationName: 'Centru', latitude: 46.77, longitude: 23.59,
    mode: 'active', modeName: 'Active', freezeReason: null, latestReading: null,
  } as const;
  const catalog = new GetDevicesHandler({ list: async () => [device] });
  const details = new GetDeviceDetailHandler({
    run: (id, read) => read({
      getSummary: async () => id === device.id
        ? { ...device, ownerLanguage: 'ro', modeVersion: null, lastModeCommandId: null }
        : null,
      getLatestCommand: async () => null,
      getRecentEvents: async () => [],
      getRecentNotifications: async () => [],
    }),
  });
  const update = new UpdateOwnerLanguageHandler({ setOwnerLanguage: async id => id === device.id });
  return startApi(t, DevicesController, catalog, details, update);
}
