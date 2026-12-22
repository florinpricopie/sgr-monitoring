import type { DeviceRepository } from '../device.repository';

export class GetDevicesHandler {
  constructor(private readonly devices: DeviceRepository) {}

  execute() {
    return this.devices.list();
  }
}
