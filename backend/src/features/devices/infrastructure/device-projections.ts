import { commandSelect, notificationSelect } from '../../../infrastructure/database/read-projections';
import { historyLimit } from '../../../shared/domain/history';

// Keep the telemetry order and timestamp format aligned with the outbox summary.
export const latestReading = `
    SELECT reading_id AS "readingId", fill_percent AS "fillPercent", incident_locked AS "incidentLocked",
           to_char(measured_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "measuredAt"
    FROM telemetry_readings WHERE device_id = d.id
    ORDER BY measured_at DESC, reading_id DESC LIMIT 1`;

// Match both ordered windows, including late arrivals and edits, without loading mail bodies.
export const historyRevision = `md5(ARRAY(
      SELECT event_id::text || ':' || xmin::text FROM device_events
      WHERE device_id = d.id ORDER BY occurred_at DESC, event_id DESC LIMIT ${historyLimit}
    )::text || '/' || ARRAY(
      SELECT event_id::text || ':' || xmin::text FROM simulated_device_emails
      WHERE device_id = d.id ORDER BY occurred_at DESC, event_id LIMIT ${historyLimit}
    )::text)`;

export const latestCommand = `${commandSelect}
    WHERE c.device_id = d.id
    ORDER BY c.created_at DESC, c.id DESC LIMIT 1`;

export const recentEvents = `
    SELECT event_id AS "eventId", type_id AS "typeId",
           to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "occurredAt"
    FROM device_events WHERE device_id = d.id
    ORDER BY occurred_at DESC, event_id DESC LIMIT ${historyLimit}`;

export const recentNotifications = `${notificationSelect} WHERE device_id = d.id
    ORDER BY occurred_at DESC, event_id LIMIT ${historyLimit}`;
