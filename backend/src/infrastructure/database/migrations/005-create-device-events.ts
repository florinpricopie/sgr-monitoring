export const createDeviceEvents = {
  version: '005-create-device-events',
  sql: `
    CREATE TABLE device_events (
      device_id text NOT NULL REFERENCES devices (id) ON DELETE RESTRICT,
      event_id uuid NOT NULL,
      type text NOT NULL CHECK (type = 'containerEmptied'),
      occurred_at timestamptz NOT NULL,
      PRIMARY KEY (device_id, event_id)
    );
  `,
};
