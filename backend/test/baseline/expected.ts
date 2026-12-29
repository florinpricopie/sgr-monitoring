const measuredAt = '2026-01-01T10:00:00.000Z';
const active = { version: 0, mode: 'active', modeName: 'Activ', freezeReason: null };

export const devices = [
  { ...active, id: 'sgr-01', locationName: 'Punct demo Centru', latitude: 46.7708, longitude: 23.5898,
    latestReading: null },
  { ...active, id: 'sgr-02', locationName: 'Punct demo Mănăștur', latitude: 46.7555, longitude: 23.5563,
    latestReading: { readingId: 'full', fillPercent: 100, incidentLocked: false, measuredAt } },
  { ...active, id: 'sgr-03', locationName: 'Punct demo Gheorgheni', latitude: 46.7671, longitude: 23.6165,
    latestReading: { readingId: 'door', fillPercent: 42, incidentLocked: true, measuredAt } },
];

const event = { eventId: '10000000-0000-4000-8000-000000000001', occurredAt: measuredAt };
export const notifications = [{
  ...event, deviceId: 'sgr-03', recipient: 'sgr-03@example.test',
  subject: 'Alertă', body: 'Ușa este deschisă.', language: 'ro',
  translation: { subject: 'Alert', body: 'The door is open.', language: 'en' },
}];

const replacement = { type: 'replaceBag', mode: null, freezeReason: null, failureReason: null };
export const commands = [
  { ...replacement, commandId: '20000000-0000-4000-8000-000000000001',
    status: 'pending', expiresAt: '2099-01-01T10:00:10.000Z' },
  { ...replacement, commandId: '20000000-0000-4000-8000-000000000002',
    status: 'applied', expiresAt: '2026-01-01T09:00:10.000Z' },
  { ...replacement, commandId: '20000000-0000-4000-8000-000000000003',
    status: 'failed', expiresAt: '2026-01-01T09:01:10.000Z',
    failureReason: 'Aparatul nu a ajuns la pragul de umplere.', reasonCode: 'FILL_THRESHOLD_NOT_REACHED' },
  { ...replacement, commandId: '20000000-0000-4000-8000-000000000004',
    status: 'expired', expiresAt: '2026-01-01T09:02:10.000Z' },
];

export const detail = {
  ...devices[2], ownerLanguage: 'ro', modeVersion: null, lastModeCommandId: null,
  latestCommand: commands[0], events: [{ ...event, typeId: 3 }], notifications,
};
