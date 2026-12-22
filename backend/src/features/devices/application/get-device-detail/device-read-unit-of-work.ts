import type { DeviceDetail } from '../device.repository';

export type DeviceOverview = Omit<DeviceDetail, 'latestCommand' | 'events' | 'notifications'>;

export interface DeviceDetailReader {
  getSummary(): Promise<DeviceOverview | null>;
  getLatestCommand(): Promise<DeviceDetail['latestCommand']>;
  getRecentEvents(): Promise<DeviceDetail['events']>;
  getRecentNotifications(): Promise<DeviceDetail['notifications']>;
}

export abstract class DeviceReadUnitOfWork {
  abstract run<T>(deviceId: string, read: (reader: DeviceDetailReader) => Promise<T>): Promise<T>;
}
