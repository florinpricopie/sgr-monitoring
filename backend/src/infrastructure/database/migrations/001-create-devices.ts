export const createDevices = {
  version: '001-create-devices',
  sql: `
    CREATE TABLE devices (
      id text PRIMARY KEY,
      location_name text NOT NULL,
      latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
      longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
      mode text NOT NULL DEFAULT 'active' CHECK (mode IN ('active', 'maintenance'))
    )
  `,
};
