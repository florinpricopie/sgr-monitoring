import type { EmailContent, NotificationLanguage } from '../../../shared/domain/device-notification';

export function tamperingEmail(deviceId: string, location: string, language: NotificationLanguage) {
  const versions: Record<NotificationLanguage, EmailContent> = {
    ro: {
      language: 'ro',
      subject: `Suspiciune de manipulare la aparatul ${deviceId}`,
      body: `Aparatul ${deviceId} (${location}) a detectat deschiderea ușii de service în timpul colectării și s-a blocat automat. Verificați aparatul și confirmați verificarea în panoul de administrare.`,
    },
    en: {
      language: 'en',
      subject: `Suspected tampering at device ${deviceId}`,
      body: `Device ${deviceId} (${location}) detected that the service door opened during collection and locked automatically. Inspect the device and confirm the inspection in the administration panel.`,
    },
  };
  return { original: versions[language], translation: versions[language === 'ro' ? 'en' : 'ro'] };
}
