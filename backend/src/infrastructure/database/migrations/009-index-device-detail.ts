export const indexDeviceDetail = {
  version: '009-index-device-detail',
  sql: `
    CREATE INDEX device_emails_by_device_idx ON simulated_device_emails (device_id, occurred_at DESC, event_id);
    CREATE INDEX device_commands_latest_idx ON device_commands (device_id, created_at DESC, id DESC);
    CREATE INDEX device_events_latest_idx ON device_events (device_id, occurred_at DESC, event_id DESC);
  `,
};
