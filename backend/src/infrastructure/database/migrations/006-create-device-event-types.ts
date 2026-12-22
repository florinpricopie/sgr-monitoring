export const createDeviceEventTypes = {
  version: '006-create-device-event-types',
  sql: `
    CREATE TABLE device_event_types (
      id smallint PRIMARY KEY,
      code text NOT NULL UNIQUE,
      name text NOT NULL
    );

    INSERT INTO device_event_types (id, code, name)
    VALUES (1, 'containerEmptied', 'Container golit');

    ALTER TABLE device_events ADD COLUMN type_id smallint;

    UPDATE device_events
    SET type_id = device_event_types.id
    FROM device_event_types
    WHERE device_event_types.code = device_events.type;

    ALTER TABLE device_events
      ALTER COLUMN type_id SET NOT NULL,
      ADD CONSTRAINT device_events_type_id_fkey
        FOREIGN KEY (type_id) REFERENCES device_event_types (id) ON DELETE RESTRICT,
      DROP COLUMN type;
  `,
};
