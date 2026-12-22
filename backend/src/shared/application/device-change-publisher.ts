import type { DeviceSummary } from '../domain/device-summary';

export type DeviceChange = {
  type: 'device.changed';
  id: string;
  deviceId: string;
  summary?: DeviceSummary;
};

export abstract class DeviceChangePublisher {
  abstract publish(change: DeviceChange): Promise<void>;
}
