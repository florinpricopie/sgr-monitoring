import type { DeviceRepository, DeviceSelection } from '../device.repository';
import type { GetDeviceDetailQuery } from './get-device-detail.query';

export class GetDeviceDetailHandler {
  constructor(private readonly devices: Pick<DeviceRepository, 'findById'>) {}

  execute({ deviceId }: GetDeviceDetailQuery, selection: DeviceSelection) {
    return this.devices.findById(deviceId, selection);
  }
}
