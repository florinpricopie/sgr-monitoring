import type { DeviceDetail } from '../device.repository';
import type { DeviceReadUnitOfWork } from './device-read-unit-of-work';
import type { GetDeviceDetailQuery } from './get-device-detail.query';

export class GetDeviceDetailHandler {
  constructor(private readonly snapshots: DeviceReadUnitOfWork) {}

  execute({ deviceId }: GetDeviceDetailQuery): Promise<DeviceDetail | null> {
    return this.snapshots.run(deviceId, async reader => {
      const device = await reader.getSummary();
      if (!device) return null;

      const latestCommand = await reader.getLatestCommand();
      const events = await reader.getRecentEvents();
      const notifications = await reader.getRecentNotifications();

      return { ...device, latestCommand, events, notifications };
    });
  }
}
