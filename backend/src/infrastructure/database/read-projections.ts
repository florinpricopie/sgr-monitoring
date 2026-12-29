// Shared by the standalone lookups and the per-device subqueries.
export const commandSelect = `
    SELECT c.id AS "commandId", c.command_type AS type, s.code AS status,
           m.code AS mode, c.freeze_reason AS "freezeReason", c.failure_reason AS "failureReason",
           to_char(c.expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "expiresAt"
    FROM device_commands c
    JOIN command_statuses s ON s.id = c.status_id
    LEFT JOIN device_modes m ON m.id = c.mode_id`;

export const notificationSelect = `
    SELECT device_id AS "deviceId", event_id AS "eventId", recipient, subject, body, language, translation,
           to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "occurredAt"
    FROM simulated_device_emails`;
