# SGR device protocol

The NestJS backend and the simulator exchange UTF-8 JSON through Mosquitto with MQTT QoS 1. The topic identifies the machine. The examples below use `sgr-01`.

## MQTT topics

| Topic | Producer | Consumer |
| --- | --- | --- |
| `sgr/devices/{deviceId}/telemetry` | Simulator | Backend |
| `sgr/devices/{deviceId}/commands` | Backend | Simulator |
| `sgr/devices/{deviceId}/command-results` | Simulator | Backend |
| `sgr/devices/{deviceId}/events` | Simulator | Backend |
| `sgr/devices/{deviceId}/event-acks` | Backend | Simulator |

## Telemetry

Example for `sgr/devices/sgr-01/telemetry`.

```json
{
  "readingId": "f2c9c389-1de8-45cb-8a77-1ea7c3df5364",
  "fillPercent": 76,
  "incidentLocked": false,
  "modeState": { "mode": "active", "freezeReason": null, "version": 0, "commandId": null },
  "measuredAt": "2026-01-15T12:00:00.000Z"
}
```

The simulator sends readings on connection, every five seconds, and after applying a command. It keeps reporting while collection is paused. `fillPercent` ranges from 0 to 100 and `measuredAt` records when the measurement was taken. The backend treats an omitted `incidentLocked` as `false` for compatibility with earlier messages.

The backend stores one reading per `(deviceId, readingId)`. The GraphQL catalog selects the latest reading by `measuredAt` regardless of delivery order. The frontend labels a reading **Date vechi** (Stale data) when it reaches 20 seconds old. The fill level and reading time stay visible.

### Mode snapshots

Every new reading includes `modeState`. An applied `setMode` result includes the same shape with its own command ID. Other results omit the field. The initial version is zero with a null ID. Each new applied mode command advances the counter once. A positive version requires a UUID. The reason is null except for `waitingForReturo` in `maintenance`. Switching to `active` clears the reason.

An omitted snapshot is compatible with older senders. A malformed snapshot invalidates the payload. For a valid reading, a stale, conflicting or unmatched mode cannot overwrite a newer state. Independent measurements still use `measuredAt`. See [ADR 007](decisions/007-device-state-reconciliation.md).

## Commands and results

Example for `sgr/devices/sgr-01/commands`.

```json
{
  "commandId": "483763ec-8dfb-441c-80de-a946a23892c5",
  "type": "setMode",
  "mode": "maintenance",
  "freezeReason": "waitingForReturo",
  "expiresAt": "2026-01-15T12:00:10.000Z"
}
```

`setMode` accepts `maintenance` (Freeze) and `active` (Unfreeze). The optional `freezeReason` may be `waitingForReturo` in maintenance mode. The `replaceBag`, `simulateDoorOpen`, and `resolveIncident` commands carry `commandId`, `type`, and `expiresAt`.

The backend stores a new command as `pending` with a 10-second deadline before publishing it. It allows one pending command per machine. On startup it republishes pending commands that are still within the deadline, using their original IDs.

### Command results

Example for `sgr/devices/sgr-01/command-results`.

```json
{
  "commandId": "483763ec-8dfb-441c-80de-a946a23892c5",
  "status": "applied",
  "modeState": {
    "mode": "maintenance",
    "freezeReason": "waitingForReturo",
    "version": 1,
    "commandId": "483763ec-8dfb-441c-80de-a946a23892c5"
  }
}
```

A new `failed` result carries a stable `reasonCode`.

```json
{
  "commandId": "483763ec-8dfb-441c-80de-a946a23892c5",
  "status": "failed",
  "reasonCode": "NO_OPEN_INCIDENT"
}
```

| Code | Meaning |
| --- | --- |
| `COMMAND_EXPIRED` | The simulator received the command after its deadline. |
| `FILL_THRESHOLD_NOT_REACHED` | The bag is at or below 95% capacity. |
| `DEVICE_NOT_ACCEPTING` | A door opening can only be simulated while the machine accepts containers. |
| `NO_OPEN_INCIDENT` | There is no incident to resolve. |
| `UNKNOWN_COMMAND` | The simulator cannot apply the command type. Invalid MQTT requests are still discarded at parsing time. |

Upgrade the backend before the simulator. The backend accepts legacy failures with a nonempty `reason` of up to 512 characters. When `reasonCode` is present, it takes precedence and must be one of the codes above. Unknown codes are discarded.

### Timing and expiration

The simulator checks `expiresAt` before applying a new command, records the result in SQLite, and returns the saved result when the same `(deviceId, commandId)` is delivered again.

The backend finalizes a pending command at most once, using a valid result from the corresponding machine. Eligibility depends on when the backend received the MQTT message, even if its database transaction finishes later. A timely applied `setMode` result updates command status and reconciles the mode in one transaction. Telemetry can update the mode before the result arrives or after expiry.

After the deadline, a background worker marks an unconfirmed command `expired` even when no clients are connected. Reads can briefly return `pending` until the update commits. A new command request can also expire a previous command immediately. That frees the pending slot and leaves the reconciled mode unchanged. The console refreshes the selected detail at the deadline when connected, or every two seconds while polling. It shows **Expirată** (Expired) for `expired`, and `failureReason` contains a message only for `failed`.

## Events and acknowledgments

Example for `sgr/devices/sgr-01/events`.

```json
{
  "eventId": "a030a34d-cd82-442a-96dc-1f93ada98ba6",
  "typeId": 1,
  "occurredAt": "2026-01-15T12:00:10.000Z"
}
```

| `typeId` | Event | Trigger |
| --- | --- | --- |
| `1` | `containerEmptied` | The operator confirms a bag change. |
| `2` | `containerFull` | Fill level rises above 95%. |
| `3` | `suspectedTampering` | The service door opens while the machine accepts containers. |

### Delivery and deduplication

The simulator persists events in SQLite and sends the oldest queued event for each machine. It retries the same event ID on the first eligible cycle after 10 seconds or on reconnect. After a restart it resumes delivery from the saved queue.

Example for `sgr/devices/sgr-01/event-acks`.

```json
{
  "eventId": "a030a34d-cd82-442a-96dc-1f93ada98ba6"
}
```

The backend records events for known machines and event types. PostgreSQL keeps one event per `(deviceId, eventId)` and stores one simulated email for a new tamper incident when the machine has an owner address. The backend acknowledges both new writes and already-recorded events. The simulator removes the event from its queue after receiving this application-level acknowledgment.


See the [HTTP API](api.md) for operator requests and [command lifecycle](decisions/005-command-lifecycle.md) for late results.

## Upgrade and recovery

Upgrading from the original public demo (schema 008) applies migrations 009 through 015 on backend startup. Keep the same Compose project name so both named volumes are reused. Back up PostgreSQL and the simulator database at a consistent point with writers stopped. Avoid `docker compose down --volumes` during an upgrade.

1. Stop the old simulator and let pending commands settle. Start the backend with migration 015 before starting the new simulator. Unversioned results can change mode only while the stored version is null. Older readings still update measurements.
2. Keep the SQLite volume. The first upgrade retains the local mode and initializes the reason from matching backend detail when available. Legacy SQLite did not store the original reason or mode command ID, so historical attribution is unavailable.
3. Start the simulator with `BACKEND_GRAPHQL_URL=http://backend:3000/graphql` inside Compose. For custom deployments replace the previous `BACKEND_DEVICES_URL` setting with this GraphQL endpoint. The [bootstrap query](api.md#operational-reads) supplies the mode, reason, counter and last command ID for a missing store. An ordinary restart trusts versioned SQLite state, including version zero. Standalone operation requires both backend variables to be absent. With only the legacy variable set, startup stops before opening SQLite or connecting to MQTT. When both are set, the GraphQL URL takes precedence. An empty value, relative path or URL outside HTTP and HTTPS is rejected.
4. Upgrade the UI to see reconciliation feedback. Older clients can still use the existing catalog fields.

For a controlled store replacement, stop the old writer, drain pending deliveries and ensure PostgreSQL has the last reported version before seeding a new store. A lost, unreported transition cannot be reconstructed. If either database was restored independently with uncertain history, restore a consistent pair and clear stale broker deliveries before resuming. The demo has no device generation identifier to distinguish conflicting histories.
