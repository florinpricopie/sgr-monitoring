import type { DeviceListOptions, DeviceRepository, DeviceSelection } from '../device.repository';

export class GetDevicesHandler {
  constructor(private readonly devices: Pick<DeviceRepository, 'list'>) {}

  execute(selection: DeviceSelection, options: DeviceListOptions) {
    return this.devices.list(selection, options);
  }
}
