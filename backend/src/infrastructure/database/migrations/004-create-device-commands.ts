export const createDeviceCommands = {
  version: '004-create-device-commands',
  sql: `
    CREATE TABLE command_statuses (
      id smallint PRIMARY KEY,
      code text NOT NULL UNIQUE,
      name text NOT NULL
    );

    INSERT INTO command_statuses (id, code, name)
    VALUES (1, 'pending', 'În așteptare'),
           (2, 'applied', 'Aplicată'),
           (3, 'failed', 'Eșuată');

    CREATE TABLE device_commands (
      id uuid PRIMARY KEY,
      device_id text NOT NULL REFERENCES devices (id) ON DELETE RESTRICT,
      mode_id smallint NOT NULL REFERENCES device_modes (id) ON DELETE RESTRICT,
      status_id smallint NOT NULL REFERENCES command_statuses (id) ON DELETE RESTRICT,
      created_at timestamptz NOT NULL,
      expires_at timestamptz NOT NULL,
      failure_reason text,
      CHECK (expires_at = created_at + interval '10 seconds'),
      CHECK ((status_id = 3) = (failure_reason IS NOT NULL)),
      CHECK (char_length(failure_reason) BETWEEN 1 AND 512)
    );

    CREATE UNIQUE INDEX device_commands_one_pending_idx
      ON device_commands (device_id)
      WHERE status_id = 1;
  `,
};
