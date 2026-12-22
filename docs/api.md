# HTTP API

Use `http://localhost:3000` directly or `http://localhost:8080/api` through Nginx. Send JSON with `Content-Type: application/json`.

## Endpoints

| Endpoint | Response |
| --- | --- |
| `GET /devices` | Machine catalog with reconciled `mode`, `modeName`, `freezeReason`, and `latestReading` per machine. `latestReading` is `null` until the first valid measurement. |
| `GET /devices/{deviceId}` | One machine summary plus `modeVersion`, `lastModeCommandId`, `ownerLanguage`, `latestCommand`, `events` and `notifications`. Unknown devices return HTTP 404. |
| `PUT /devices/{deviceId}/owner-language` | Accepts `{"language":"ro"}` or `{"language":"en"}` and returns the saved `ownerLanguage`. |
| `POST /devices/{deviceId}/commands` | `202 Accepted` with a `commandId`. A `409 Conflict` may include the ID of the command already pending. The server assigns the deadline. |
| `GET /devices/{deviceId}/commands/{commandId}` | Current command state and `expiresAt`. The state is `pending`, `applied`, `failed`, or `expired`. |
| `GET /devices/notifications` | Simulated owner emails from tamper incidents. |

## Devices

Compare `GET /devices` with `GET /devices/sgr-03`. The catalog returns an array. A detail response before the first reading can look like this.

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

`GET /devices` returns summaries only. Each entry includes a numeric `version` scoped to that device. The [summary event](realtime.md#device-change-notifications) carries the entire entry in `data`, with the same version on the envelope. Detail responses include the summary version, which does not track command history or events.

Opening a machine loads `GET /devices/{deviceId}`. The console refreshes only that detail on [WebSocket updates](realtime.md#websocket-delivery), with polling as a fallback. The response includes all summary fields plus the following fields.

- `modeVersion` is null before the first versioned state, zero for an initial snapshot and positive after a mode command. It increments independently of catalog `version`.
- `lastModeCommandId` is null at baseline. A match with an expired `setMode` identifies the action the machine reported applying. A matching mode alone is insufficient. Neither field appears in the public catalog or its WebSocket frames.
- `latestCommand` contains the latest command in the same format as the individual status endpoint, or `null` before the first command.
- `events` contains up to 25 recent events for this machine, newest first. Each has `eventId`, `typeId` and `occurredAt`.
- `notifications` contains up to 25 recent simulated emails for this machine, newest first. Both collections default to empty arrays.

The console reads `GET /devices/{deviceId}` without query parameters. It compares the ID returned by the command POST with `latestCommand.commandId`. If another command arrives before the next refresh, the console identifies the newer command and leaves the previous outcome unconfirmed. The individual status endpoint can still retrieve an older result by ID.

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

Example response to `GET /devices/sgr-03/commands/e1ae5c49-5bfe-4b08-a6c5-fc0390292100` after the door opens.

```json
{
  "commandId": "e1ae5c49-5bfe-4b08-a6c5-fc0390292100",
  "type": "simulateDoorOpen", "status": "applied",
  "mode": null, "freezeReason": null, "failureReason": null,
  "expiresAt": "2026-12-21T16:02:27.276Z"
}
```

Reads never expire commands. If a read still returns `pending` at the deadline, refresh after the [worker](decisions/005-command-lifecycle.md) commits.

## Notifications

`GET /devices/notifications` returns an array across devices, initially `[]`. Each simulated email identifies its `deviceId`, `eventId`, `recipient` and `occurredAt`. Match the event ID to the incident in the device detail.

### Notification languages

`PUT /devices/sgr-03/owner-language` with `{"language":"en"}` returns `{"ownerLanguage":"en"}`.


Each device defaults to Romanian. Changing its owner language affects future simulated emails and triggers a detail update. The public catalog omits the preference. The browser's interface language is independent of this setting.

Both inbox endpoints return the original `language`, `subject` and `body`. Each new message also includes a `translation` object with the same three fields in the other language. Both versions use the location at the time the event was recorded. They are saved atomically with the event. Replaying an event leaves the existing email unchanged. Migration 014 labels existing messages as Romanian with `translation: null` and preserves their text.

## Error responses

The command and device controllers include a stable `code` in application error responses. Clients can translate it while preserving the original `message` for diagnostics.

| HTTP status | Code | Client behavior |
| --- | --- | --- |
| 400 | `INVALID_OWNER_LANGUAGE` | Choose `ro` or `en` for future emails. |
| 400 | `INVALID_COMMAND` | Check the submitted command fields. |
| 404 | `DEVICE_NOT_FOUND` | The device is unavailable. |
| 404 | `COMMAND_NOT_FOUND` | The command ID is invalid or unknown for this device. |
| 409 | `COMMAND_PENDING` | Track the existing `commandId` when supplied. |

## Compatibility

Both command reads expose `reasonCode` for [known failures](device-protocol.md#command-results) and preserve `failureReason` for older clients. The backend also recognizes the original five Romanian messages in historical records. The console translates recognized codes and displays the original text for other failures. The server's `expired` status remains distinct from a device-reported failure.

The individual status and inbox endpoints remain available for compatibility.

## Limitations

This local demo has no authentication. Anyone with API access can read the simulated emails and change the owner language.
