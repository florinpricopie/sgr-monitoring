import type { CommandStatus } from '../../../shared/domain/command-status';
import type { DeviceNotification, NotificationLanguage } from '../../../shared/domain/device-notification';
import type { DeviceSummary } from '../../../shared/domain/device-summary';

// Identity is always present for lookups and cursors. Unselected fields are absent.
export interface DeviceReadModel extends Partial<DeviceSummary> {
  id: string;
  modeVersion?: number | null;
  lastModeCommandId?: string | null;
  ownerLanguage?: NotificationLanguage;
  latestCommand?: CommandStatus | null;
  events?: { eventId: string; typeId: number; occurredAt: string }[];
  notifications?: DeviceNotification[];
  historyRevision?: string;
}

export type DeviceSelection = {
  readonly [Field in Exclude<keyof DeviceReadModel, 'id'>]?: boolean;
};

export interface DeviceListOptions {
  limit: number;
  afterId?: string;
}

export abstract class DeviceRepository {
  abstract list(selection: DeviceSelection, options: DeviceListOptions): Promise<DeviceReadModel[]>;
  abstract findById(deviceId: string, selection: DeviceSelection): Promise<DeviceReadModel | null>;
}

export abstract class OwnerLanguageWriter {
  abstract setOwnerLanguage(deviceId: string, language: NotificationLanguage): Promise<boolean>;
}
