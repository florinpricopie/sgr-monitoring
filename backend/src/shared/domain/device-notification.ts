export type NotificationLanguage = 'ro' | 'en';

export interface EmailContent {
  language: NotificationLanguage;
  subject: string;
  body: string;
}

export interface DeviceNotification extends EmailContent {
  eventId: string;
  deviceId: string;
  recipient: string;
  translation: EmailContent | null;
  occurredAt: string;
}
