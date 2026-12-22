export const reportedMode = {
  version: '015-reported-mode',
  sql: `
    ALTER TABLE devices
      ADD COLUMN mode_version bigint CHECK (mode_version BETWEEN 0 AND 9007199254740991),
      ADD COLUMN last_mode_command_id uuid REFERENCES device_commands(id),
      ADD CONSTRAINT mode_identity CHECK ((coalesce(mode_version, 0) > 0) = (last_mode_command_id IS NOT NULL));
  `,
};
