import type { z } from 'zod';
import type { detailSchema, deviceSchema, deviceCore } from './model/deviceSchema';

export type DeviceCore = z.infer<typeof deviceCore>;
export type Device = z.infer<typeof deviceSchema>;
export type DeviceDetail = z.infer<typeof detailSchema>;
export type DeviceReading = NonNullable<Device['latestReading']>;
export type DeviceNotification = DeviceDetail['notifications'][number];

export type DevicesState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; devices: Device[] };
