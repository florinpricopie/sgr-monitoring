import type { DeviceEvent } from '../../domain/device-event';

export interface RecordDeviceEventCommand extends DeviceEvent {
  readonly deviceId: string;
}
