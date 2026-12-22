export const createDeviceChangeOutbox = {
  version: '010-device-change-outbox',
  sql: `
    CREATE TABLE device_change_outbox (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      device_id text NOT NULL,
      available_at timestamptz NOT NULL DEFAULT clock_timestamp()
    );
    CREATE INDEX device_change_outbox_ready ON device_change_outbox (available_at, id);
  `,
};
