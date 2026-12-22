export const versionDeviceSummary = {
  version: '012-version-device-summary',
  sql: `
    ALTER TABLE devices ADD COLUMN summary_version integer NOT NULL DEFAULT 0;
    CREATE VIEW device_summaries AS
    SELECT devices.id, devices.summary_version AS version, devices.location_name AS "locationName", devices.latitude, devices.longitude,
           device_modes.code AS mode, device_modes.name AS "modeName",
           devices.freeze_reason AS "freezeReason",
           latest.reading AS "latestReading"
    FROM devices
    JOIN device_modes ON device_modes.id = devices.mode_id
    LEFT JOIN LATERAL (
      SELECT json_build_object(
        'readingId', reading_id,
        'fillPercent', fill_percent,
        'incidentLocked', incident_locked,
        'measuredAt', to_char(measured_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      ) AS reading
      FROM telemetry_readings
      WHERE device_id = devices.id
      ORDER BY measured_at DESC, reading_id DESC
      LIMIT 1
    ) AS latest ON true;

    ALTER TABLE device_change_outbox ADD COLUMN summary jsonb;
    UPDATE device_change_outbox AS pending
    SET summary = to_jsonb(snapshot)
    FROM device_summaries AS snapshot
    WHERE pending.device_id = snapshot.id AND pending.event_type = 'device.summary.updated';
  `,
};
