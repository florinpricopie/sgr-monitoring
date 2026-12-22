export const createDeviceModes = {
  version: '002-create-device-modes',
  sql: `
    CREATE TABLE device_modes (
      id smallint PRIMARY KEY,
      code text NOT NULL UNIQUE,
      name text NOT NULL
    );

    INSERT INTO device_modes (id, code, name)
    VALUES (1, 'active', 'Activ'),
           (2, 'maintenance', 'În mentenanță');

    ALTER TABLE devices ADD COLUMN mode_id smallint;

    UPDATE devices
    SET mode_id = device_modes.id
    FROM device_modes
    WHERE device_modes.code = devices.mode;

    ALTER TABLE devices
      ALTER COLUMN mode_id SET NOT NULL,
      ADD CONSTRAINT devices_mode_id_fkey
        FOREIGN KEY (mode_id) REFERENCES device_modes (id) ON DELETE RESTRICT,
      DROP COLUMN mode;
  `,
};
