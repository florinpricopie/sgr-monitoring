import type { NotificationLanguage } from '../../../../shared/domain/device-notification';

export class UpdateOwnerLanguageRules {
  static isSupported(language: unknown): language is NotificationLanguage {
    return language === 'ro' || language === 'en';
  }
}
