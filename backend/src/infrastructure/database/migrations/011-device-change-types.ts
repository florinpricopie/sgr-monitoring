export const addDeviceChangeTypes = {
  version: '011-device-change-types',
  sql: `
    ALTER TABLE device_change_outbox ADD COLUMN event_type text;

    -- Pending legacy invalidations covered both views. Keep the original ID for detail.
    INSERT INTO device_change_outbox (device_id, event_type, available_at)
    SELECT device_id, 'device.summary.updated', available_at FROM device_change_outbox;

    UPDATE device_change_outbox SET event_type = 'device.detail.updated' WHERE event_type IS NULL;
    ALTER TABLE device_change_outbox
      ALTER COLUMN event_type SET NOT NULL,
      ADD CHECK (event_type IN ('device.summary.updated', 'device.detail.updated'));
  `,
};
