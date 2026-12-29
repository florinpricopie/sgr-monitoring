# HTTP API

Use `http://localhost:3000` directly or `http://localhost:8080/api` through Nginx. Send JSON with `Content-Type: application/json`.

## Endpoints

| Endpoint | Response |
| --- | --- |
| `GET /ready` | HTTP 200 with `{"ready":true}` when PostgreSQL resolves the required schema. HTTP 503 on probe failure. |
| `POST /graphql` | [Read-only application queries](#graphql-catalog). Check both HTTP status and GraphQL errors. |
| `PUT /devices/{deviceId}/owner-language` | Accepts `{"language":"ro"}` or `{"language":"en"}` and returns the saved `ownerLanguage`. |
| `POST /devices/{deviceId}/commands` | `202 Accepted` with a `commandId`. A `409 Conflict` may include the ID of the command already pending. The server assigns the deadline. |

## Operational reads

Compose checks `GET /ready` before starting the simulator and frontend. The probe resolves the summary view, mode columns, commands, events, notifications and outbox with a zero-row query. It does not depend on catalog size, telemetry freshness or broker connectivity. See the [migration guide](#device-read-migration) for retired routes.

The [simulator](../simulator/src/bootstrap.js) sends this query once per machine without versioned SQLite state.

```graphql
query DeviceBootstrap($id: ID!) {
  device(id: $id) { id mode freezeReason modeVersion lastModeCommandId }
}
```

The five-second timeout applies per device. A failed HTTP request, GraphQL errors, missing device or invalid state stops startup before connecting to MQTT.

## Devices

The [catalog](#graphql-catalog) returns each page under `data.devicesConnection.nodes`. Before the first reading, the object under `data.device` can look like this when the client selects the fields shown.

```json
{
  "id": "sgr-03", "version": 0, "locationName": "Punct demo Gheorgheni",
  "latitude": 46.7671, "longitude": 23.6165, "mode": "active",
  "modeName": "Activ", "freezeReason": null, "latestReading": null,
  "modeVersion": null, "lastModeCommandId": null,
  "ownerLanguage": "ro", "latestCommand": null, "events": [], "notifications": []
}
```

## Device detail

The built-in DeviceCatalog operation requests summaries only. Each entry includes a numeric `version` scoped to that device. The [summary event](realtime.md#device-change-notifications) carries the entire entry in `data`, with the same version on the envelope. The Admin detail operations omit the summary version and use `historyRevision` to detect history changes.

The [operator screen](#admin-refresh-cycle) reads detail via GraphQL. The device selection can include all summary fields plus the following fields.

- `modeVersion` is null before the first versioned state, zero for an initial snapshot and positive after a mode command. It increments independently of catalog `version`.
- `lastModeCommandId` is null at baseline. A match with an expired `setMode` identifies the action the machine reported applying. A matching mode alone is insufficient. The default DeviceCatalog operation and WebSocket frames omit both fields.
- `latestCommand` contains the latest command as a GraphQL `Command`, or `null` before the first command.
- `events` contains up to 25 recent events for this machine, newest first. Each has `eventId`, `typeId` and `occurredAt`.
- `notifications` contains up to 25 recent simulated emails for this machine, newest first. Both collections default to empty arrays.

The console compares the ID returned by the command POST with `latestCommand.commandId`. If another command arrives before the next refresh, the console identifies the newer command and leaves the previous outcome unconfirmed. Use `command(deviceId: $deviceId, commandId: $commandId)` to retrieve an older result by ID.

## Commands

Send `POST /devices/sgr-03/commands` with one of these bodies.

| Action | Request |
| --- | --- |
| Pause | `{"type":"setMode","mode":"maintenance"}` |
| Wait for pickup | `{"type":"setMode","mode":"maintenance","freezeReason":"waitingForReturo"}` |
| Resume | `{"type":"setMode","mode":"active"}` |
| Replace a full bag | `{"type":"replaceBag"}` |
| Simulate an incident | `{"type":"simulateDoorOpen"}` |
| Confirm inspection | `{"type":"resolveIncident"}` |

A 202 response such as `{"commandId":"e1ae5c49-5bfe-4b08-a6c5-fc0390292100"}` confirms acceptance. Check the result separately.

## Command status

The [Status query](#graphql-detail-status-and-inbox) returns the command under `data.command`. Pass the device ID and the ID returned by the command POST. Valid states are `pending`, `applied`, `failed` and `expired`. For example, after the door opens the command object can look like this.

```json
{
  "commandId": "e1ae5c49-5bfe-4b08-a6c5-fc0390292100",
  "type": "simulateDoorOpen", "status": "applied",
  "mode": null, "freezeReason": null, "reasonCode": null, "failureReason": null,
  "expiresAt": "2026-12-21T16:02:27.276Z"
}
```

Reads never expire commands. If a read still returns `pending` at the deadline, refresh after the [worker](decisions/005-command-lifecycle.md) commits.

## Notifications

The [Inbox query](#graphql-detail-status-and-inbox) returns an array across devices under `data.notifications`, initially `[]`. Each simulated email identifies its `deviceId`, `eventId`, `recipient` and `occurredAt`. Match the event ID to the incident in the device detail.

### Notification languages

`PUT /devices/sgr-03/owner-language` with `{"language":"en"}` returns `{"ownerLanguage":"en"}`.


Each device defaults to Romanian. Changing its owner language affects future simulated emails and triggers a detail update. The default DeviceCatalog operation omits the preference. The browser's interface language is independent of this setting.

Both `notifications` and `device.notifications` expose the original `language`, `subject` and `body`. Each new message also includes a `translation` object with the same three fields in the other language. Both versions use the location at the time the event was recorded. They are saved atomically with the event. Replaying an event leaves the existing email unchanged. Migration 014 labels existing messages as Romanian with `translation: null` and preserves their text.

## Error responses

The command and device controllers include a stable `code` in application error responses. Clients can translate it while preserving the original `message` for diagnostics.

| HTTP status | Code | Client behavior |
| --- | --- | --- |
| 400 | `INVALID_OWNER_LANGUAGE` | Choose `ro` or `en` for future emails. |
| 400 | `INVALID_COMMAND` | Check the submitted command fields. |
| 404 | `DEVICE_NOT_FOUND` | The device is unavailable. |
| 409 | `COMMAND_PENDING` | Track the existing `commandId` when supplied. |

## Device read migration

In v1.5.0 the four v1.0.0 routes below return HTTP 404. Upgrade clients and backend together. See [upgrade and rollback](releases.md#device-read-cutover).

| Previous request | Replacement via POST /graphql | Result |
| --- | --- | --- |
| `GET /devices` | [Paginated catalog](#paginated-catalog) | `data.devicesConnection.nodes` and `data.devicesConnection.pageInfo` |
| `GET /devices/{deviceId}` | [Detail](#graphql-detail-status-and-inbox) with variable `id` | `data.device` |
| `GET /devices/{deviceId}/commands/{commandId}` | [Status](#graphql-detail-status-and-inbox) with variables `deviceId` and `commandId` | `data.command` |
| `GET /devices/notifications` | [Inbox](#graphql-detail-status-and-inbox) | `data.notifications` |

Select the fields your client consumes. The [browser operations](../frontend/src/features/devices/api/devices.graphql) show complete selections. Check HTTP status and top-level GraphQL errors before using data. An unknown device or command yields a null field and `DEVICE_NOT_FOUND` or `COMMAND_NOT_FOUND` in `errors[].extensions.code`, even with HTTP 200. Through Nginx use `/api/graphql`.

## Compatibility

GraphQL fields `command` and `device.latestCommand` expose `reasonCode` for [known failures](device-protocol.md#command-results) and preserve `failureReason` for older clients. The backend also recognizes the original five Romanian messages in historical records. The console translates recognized codes and displays the original text for other failures. The server's `expired` status remains distinct from a device-reported failure.

Despite the minor version number, v1.5.0 breaks read compatibility with v1.0.0. Both REST writes keep their contracts. Use `GET /ready` for database readiness and `devicesConnection` for the catalog.

## Limitations

This local demo has no authentication. Anyone with API access can read the simulated emails and change the owner language.

## GraphQL catalog

Send a JSON POST to `/graphql` on the backend or `/api/graphql` through Nginx. The map and operator list use the same [DeviceCatalog query](../frontend/src/features/devices/api/devices.graphql). The console uses [three detail operations](#admin-refresh-cycle) and keeps writes on REST. The backend also exposes [GraphQL detail, status and inbox queries](#graphql-detail-status-and-inbox). To try the read-only catalog against the running demo, run

```sh
curl --json '{"query":"query Catalog { devicesConnection(first: 100) { nodes { id version locationName mode latestReading { fillPercent measuredAt } } pageInfo { hasNextPage endCursor } } }"}' \
  http://localhost:8080/api/graphql
```

Check the top-level `errors` array before using `data.devicesConnection`, even for HTTP 200. GraphQL responses set `Cache-Control: no-store`. Devices are ordered by ascending ID. The repository selects the ID and requested top-level device fields. A request for IDs alone skips telemetry, mode lookups and administrative fields. Each selected relation loads its row data once per device. GraphQL returns only the nested fields requested by the client.

The [client schema](../backend/schema.graphql) defines nullable readings and freeze reasons. Map DateTime to a UTC ISO string and SummaryVersion to a non-negative JavaScript safe integer. The scalar supports values above 2³¹ − 1. The current database summary column remains a PostgreSQL integer.

The adapter accepts up to 500 GraphQL tokens, four field levels and 64 cost units per operation. The devicesConnection field allows six levels to accommodate edges.node. Each application root field costs 16 units. Each other field, spread or inline fragment costs one. Repeated fragments count each time, including selections behind conditional directives. Use the exported schema for tooling since deep introspection queries can exceed these limits.

Run `npm --prefix backend run schema:export` after schema changes. Backend tests compare the sorted export with the runtime schema. The [integration test](../backend/test/features/devices/graphql/devices.it.ts) checks the node fields and ordering against the same fixed PostgreSQL data.

The browser starts [DeviceCatalog](#paginated-catalog) with empty variables and shares one abort signal across pages. Zod validates each page. The client rejects missing or repeated continuation cursors and empty pages that claim more results. It reconciles the complete list with WebSocket updates only after the last page. A failed refresh leaves the previous catalog visible. A failed initial load offers a retry.

After changing the operation or the exported schema, run `npm --prefix frontend run codegen` and commit the [generated client types and query](../frontend/src/features/devices/api/devices.generated.ts). CI runs `npm --prefix frontend run codegen:check` to validate the operation and catch stale output. The browser only needs the generated query string at runtime.

## Shared Device type

The nodes of `devicesConnection` and the result of `device(id: ID!)` share the `Device` type. Replace fragment conditions using `on DeviceDetail` with `on Device` and regenerate clients when upgrading from stage 5. The operation name `DeviceDetail` remains valid. Deploy the updated frontend and backend together.

```graphql
query Compare($id: ID!) {
  devicesConnection(first: 25) { nodes { ...Snapshot } }
  device(id: $id) { ...Snapshot }
}

fragment Snapshot on Device {
  id
  mode
  latestCommand { status }
  events { eventId occurredAt }
}
```

The list loads selected relations in one SQL statement per root response key. Repeated selections of the same relation share one projection. Each device gets its own latest command and up to 25 recent events and 25 recent emails. A device without a command returns null. Empty histories return empty arrays. The built-in catalog operation still requests summaries only.

The local demo has no authentication. Custom queries can request administrative fields, including simulated mail, for the entire list. Client selections do not enforce permissions.

In addition to the static query limits, each catalog root has a budget of 50,000 units. Each device costs one unit plus one per selected field. Descendant fields under events or notifications cost 25 units each. Requesting historyRevision adds 50. The estimate counts aliases and repeated selections after evaluating directives. The resolver multiplies the per-device cost by the requested page size before reading PostgreSQL. It fetches up to one extra row to determine `hasNextPage`.

## Paginated catalog

**Breaking change in stage 8.7.** Queries selecting `Query.devices` fail GraphQL validation. Move the former device selection under `devicesConnection(first: 100, after: $after) { nodes { ... } }`, read `nodes` and request `pageInfo` as shown below. Regenerate typed clients from the [updated schema](../backend/schema.graphql).

Use `devicesConnection` for forward pagination in ascending device ID order. Omit `after` on the first request. While `hasNextPage` is true, pass the previous `endCursor` unchanged as `after`.

```graphql
query DevicePage($after: String) {
  devicesConnection(first: 25, after: $after) {
    nodes { id locationName mode latestCommand { status } }
    pageInfo { endCursor hasNextPage }
  }
}
```

Select `edges { cursor node { id } }` for a cursor per device. Both paths use the shared Device type. An empty page has empty lists, null startCursor and endCursor, and hasNextPage set to false.

Pass an integer from 1 to 100 for `first`. An out-of-range value or malformed cursor produces `INVALID_CATALOG_PAGE`. The server checks the requested page size against the 50,000-unit budget before reading PostgreSQL. Reduce `first` or the selection on `CATALOG_COST_LIMIT`.

Each page has its own snapshot. An insertion before the cursor will appear only after restarting from the beginning. An insertion after the cursor can appear on a subsequent page. The map and console request 100 nodes per page and restart at the first page on each refresh. The UI displays all devices together.

## GraphQL detail, status and inbox

Use the same JSON POST endpoint as the catalog. Send one operation per request or set `operationName` to select an operation from this document. For Detail, set the variables to `{"id":"sgr-03"}`. For Status, use the actual device ID and command ID returned by a command submission.

```graphql
query Detail($id: ID!) {
  device(id: $id) {
    id
    mode
    ownerLanguage
    latestCommand { commandId status expiresAt reasonCode failureReason }
    events { eventId typeId occurredAt }
    notifications { subject translation { language subject } }
  }
}

query Status($deviceId: ID!, $commandId: ID!) {
  command(deviceId: $deviceId, commandId: $commandId) {
    commandId type status mode freezeReason expiresAt reasonCode failureReason
  }
}

query Inbox {
  notifications {
    deviceId eventId recipient occurredAt language subject body
    translation { language subject body }
  }
}
```

Each `device` lookup uses one SQL statement. The summary and selected sections share a snapshot. Selecting `latestCommand`, `events` or `notifications` adds a bounded subquery to that statement. The resolver combines merged selections, resolves fragments and respects `@skip` and `@include`. Separate root fields have independent reads.

Events and mail are ordered newest first, with up to 25 entries per list. The inbox spans all devices. A known device without commands returns `latestCommand: null`. A missing translation or reason code is also null when selected. Unknown historical failure messages remain available in `failureReason`.

A missing device or command returns null for the affected root field. Read `errors[].extensions.code` for `DEVICE_NOT_FOUND` or `COMMAND_NOT_FOUND`. Malformed command IDs and IDs belonging to another device produce the same command error. The endpoint remains unauthenticated and is intended for the trusted local demo.

## Admin refresh cycle

The [detail operations](../frontend/src/features/devices/api/devices.graphql) each receive the device ID. Code generation packages each operation with only its referenced fragments. The shared `DeviceCore` fragment includes identity, location name, mode, freeze reason, fill percentage and incident state. Only the catalog adds coordinates, version and measurement time. Admin reads `lastModeCommandId` for command reconciliation. The screen keeps one active refresh and coalesces overlapping notifications.

| Operation | When it runs | Result |
| --- | --- | --- |
| DeviceDetail | Opening the screen, recovering from a missing device or resolving a revision mismatch | Current status and both histories |
| DeviceStatus | Every two seconds while polling, on connection changes, detail frames and command reconciliation | Current state, preference, latest command and historyRevision |
| DeviceHistory | When DeviceStatus reports a different historyRevision | Events and simulated emails including translations |

The [repository](../backend/src/features/devices/infrastructure/postgres-device.repository.ts) calculates historyRevision only on request. It uses the ordered IDs and PostgreSQL row versions of the latest 25 events and latest 25 emails in the same snapshot. These two bounded lookups detect late arrivals and edits without returning email bodies on each poll. Compare the opaque token for equality only. It is local to the database and independent of the catalog version.

The client merges a history response only when the device ID and revision match the status read. A revision mismatch triggers one complete read. Invalid data, partial GraphQL errors and HTTP failures (including a proxy 404) preserve the previous snapshot and trigger a retry. Only the GraphQL error code `DEVICE_NOT_FOUND` clears the snapshot. The next retry requests complete detail. The screen tracks the REST command receipt against latestCommand without polling the command query. See the [measurements](rest-baseline.md#stage-5-admin-refresh).
