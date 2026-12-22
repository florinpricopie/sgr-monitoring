export const addDeviceOperatingScenarios = {
  version: '007-add-device-operating-scenarios',
  sql: `
    ALTER TABLE devices
      ADD COLUMN freeze_reason text
        CHECK (freeze_reason IS NULL OR (freeze_reason = 'waitingForReturo' AND mode_id = 2)),
      ADD COLUMN owner_email text;

    ALTER TABLE device_commands
      ADD COLUMN command_type text NOT NULL DEFAULT 'setMode'
        CHECK (command_type IN ('setMode', 'replaceBag', 'simulateDoorOpen', 'resolveIncident')),
      ALTER COLUMN mode_id DROP NOT NULL,
      ADD CHECK ((command_type = 'setMode') = (mode_id IS NOT NULL)),
      ADD COLUMN freeze_reason text
        CHECK (freeze_reason IS NULL OR (freeze_reason = 'waitingForReturo' AND mode_id IS NOT DISTINCT FROM 2));

    ALTER TABLE telemetry_readings
      ADD COLUMN incident_locked boolean NOT NULL DEFAULT false;

    INSERT INTO device_event_types (id, code, name)
    VALUES (2, 'containerFull', 'Container plin'),
           (3, 'suspectedTampering', 'Suspiciune de manipulare');

    CREATE TABLE simulated_device_emails (
      device_id text NOT NULL,
      event_id uuid NOT NULL,
      recipient text NOT NULL,
      subject text NOT NULL,
      body text NOT NULL,
      occurred_at timestamptz NOT NULL,
      PRIMARY KEY (device_id, event_id),
      FOREIGN KEY (device_id, event_id) REFERENCES device_events (device_id, event_id) ON DELETE RESTRICT
    );

    CREATE INDEX simulated_device_emails_latest_idx
      ON simulated_device_emails (occurred_at DESC, device_id, event_id);
  `,
};
