export const notificationLanguages = {
  version: '014-notification-languages',
  sql: `
    ALTER TABLE devices ADD COLUMN owner_language varchar(2) NOT NULL DEFAULT 'ro'
      CHECK (owner_language IN ('ro', 'en'));

    ALTER TABLE simulated_device_emails
      ADD COLUMN language varchar(2) NOT NULL DEFAULT 'ro' CHECK (language IN ('ro', 'en')),
      ADD COLUMN translation jsonb;
  `,
};
