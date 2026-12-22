import type { CommandStatus } from '../../../shared/domain/command-status';
import type { DeviceNotification, NotificationLanguage } from '../../../shared/domain/device-notification';
import type { DeviceSummary } from '../../../shared/domain/device-summary';

export type { DeviceSummary };

export interface DeviceDetail extends DeviceSummary {
  modeVersion: number | null;
  lastModeCommandId: string | null;
  ownerLanguage: NotificationLanguage;
  latestCommand: CommandStatus | null;
  events: { eventId: string; typeId: number; occurredAt: string }[];
  notifications: DeviceNotification[];
}

export abstract class OwnerLanguageWriter {
  abstract setOwnerLanguage(deviceId: string, language: NotificationLanguage): Promise<boolean>;
}

export abstract class DeviceRepository {
  abstract list(): Promise<DeviceSummary[]>;
}
