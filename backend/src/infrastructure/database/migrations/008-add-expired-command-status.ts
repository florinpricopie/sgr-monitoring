export const addExpiredCommandStatus = {
  version: '008-add-expired-command-status',
  sql: `
    INSERT INTO command_statuses (id, code, name)
    VALUES (4, 'expired', 'Expirată');

    UPDATE device_commands
    SET status_id = 4
    WHERE status_id = 1 AND expires_at <= clock_timestamp();
  `,
};
