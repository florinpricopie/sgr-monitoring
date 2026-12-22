export const createTelemetryReadings = {
  version: '003-create-telemetry-readings',
  sql: `
    CREATE TABLE telemetry_readings (
      device_id text NOT NULL REFERENCES devices (id) ON DELETE RESTRICT,
      reading_id text NOT NULL CHECK (char_length(reading_id) BETWEEN 1 AND 128),
      fill_percent double precision NOT NULL CHECK (fill_percent BETWEEN 0 AND 100),
      measured_at timestamptz NOT NULL,
      PRIMARY KEY (device_id, reading_id)
    );

    CREATE INDEX telemetry_readings_latest_idx
      ON telemetry_readings (device_id, measured_at DESC, reading_id DESC);
  `,
};
