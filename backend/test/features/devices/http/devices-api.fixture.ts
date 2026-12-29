import type { TestContext } from 'node:test';
import { UpdateOwnerLanguageHandler } from '../../../../src/features/devices/application/update-owner-language/update-owner-language.handler';
import { DevicesController } from '../../../../src/features/devices/http/devices.controller';
import { startApi } from '../../../support/http';

export function startDevicesApi(t: TestContext) {
  const update = new UpdateOwnerLanguageHandler({ setOwnerLanguage: async id => id === 'sgr-01' });
  return startApi(t, DevicesController, update);
}
