export const singleDeviceChange = {
  version: '013-single-device-change',
  // Keep all pending IDs and snapshots. Older rows have no transaction ID to pair them safely.
  sql: 'ALTER TABLE device_change_outbox DROP COLUMN event_type',
};
