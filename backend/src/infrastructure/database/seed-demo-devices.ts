export const seedDemoDevices = `
  INSERT INTO devices (id, location_name, latitude, longitude, mode_id, owner_email)
  SELECT demo.id, demo.location_name, demo.latitude, demo.longitude,
         (SELECT id FROM device_modes WHERE code = 'active'), demo.owner_email
  FROM (VALUES
    ('sgr-01', 'Punct demo Centru', 46.7708, 23.5898, 'sgr-01@example.test'),
    ('sgr-02', 'Punct demo Mănăștur', 46.7555, 23.5563, 'sgr-02@example.test'),
    ('sgr-03', 'Punct demo Gheorgheni', 46.7671, 23.6165, 'sgr-03@example.test')
  ) AS demo(id, location_name, latitude, longitude, owner_email)
  ON CONFLICT (id) DO UPDATE SET owner_email = EXCLUDED.owner_email
  WHERE devices.owner_email IS NULL
`;
