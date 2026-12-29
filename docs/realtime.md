# Real-time updates

Run commands from the repository root. Start with the [default demo](../README.md#quick-start) if you only need the map and operator console.

| Compose configuration | Change delivery | Browser refresh |
| --- | --- | --- |
| `compose.yaml` | HTTP reads | Poll every two seconds |
| Add `compose.sqs.yaml` | Local SQS queue without a consumer | Poll every two seconds |
| Add both SQS and `compose.realtime.yaml` | Lambda sends WebSocket frames | Live updates with polling during disconnects |

Stop the current configuration with its own Compose files before switching. Rebuild the frontend to change the embedded WebSocket endpoint.

```mermaid
flowchart LR
    PG[(PostgreSQL outbox)] --> Worker[Backend worker] --> SQS
    SQS --> Lambda[Broadcast Lambda]
    Lambda -->|Query| Index[(DynamoDB)]
    Lambda --> Gateway[API Gateway] -->|WebSocket via Nginx| UI[Active view]
```

## Full WebSocket stack

Use this configuration instead of the default launch command to run the simulator with SQS, Lambda, DynamoDB and API Gateway in Floci. Use a trusted development machine. Floci needs control of the Docker engine through `/var/run/docker.sock` to run Lambda containers. No AWS account is required.

```sh
docker compose -f compose.yaml -f compose.sqs.yaml -f compose.realtime.yaml up --build -d --wait
```

Connect to `ws://127.0.0.1:8081/ws?deviceId=sgr-01`. To observe the next update from the simulator using Node.js 24, run

```sh
node -e 'const s = new WebSocket("ws://127.0.0.1:8081/ws?deviceId=sgr-01"); s.binaryType = "arraybuffer"; s.onmessage = e => { console.log(Buffer.from(e.data).toString()); s.close() }'
```

The realtime build uses one WebSocket per screen. When disconnected, the UI refreshes every two seconds and reconnects automatically. An open connection stops polling. The map and operator list apply versioned summaries locally. The detail screen fetches the selected machine on each matching notification. To use the same endpoint with Vite, run `VITE_WEBSOCKET_URL=ws://127.0.0.1:8081/ws npm --prefix frontend run dev` with the realtime stack running. Rebuild the frontend when switching Compose configurations.

See [WebSocket delivery](#websocket-delivery) for subscription and restart behavior. Stop the full stack with

```sh
docker compose -f compose.yaml -f compose.sqs.yaml -f compose.realtime.yaml down
```

## Device change notifications

The default stack has no AWS dependency at runtime. To enable SQS locally, run the following from the repository root.

```sh
docker compose -f compose.yaml -f compose.sqs.yaml up --build -d
```

Stop the stack with `docker compose -f compose.yaml -f compose.sqs.yaml down`.

The overlay starts Floci and creates the `changes` queue before the backend starts. It supplies test credentials, `AWS_REGION`, `AWS_ENDPOINT_URL_SQS` and `DEVICE_CHANGES_QUEUE_URL`. This configuration only publishes to the queue. The [isolated delivery test](../tests/integration/realtime/README.md) also provisions the consumer and WebSocket API.

[DeviceChangePublisher](../backend/src/shared/application/device-change-publisher.ts) is a shared application contract. With no queue URL the provider does nothing. With a queue URL the [SQS adapter](../backend/src/infrastructure/sqs/sqs-device-change-publisher.ts) uses the AWS SDK credential and region configuration. Each changed device transaction produces one logical SQS message. A change confined to detail has this payload.

```json
{ "type": "device.changed", "deviceId": "sgr-02", "id": "fd527b10-723e-46ae-b99a-3972764e5668" }
```

When the summary changes, the same message also carries a `summary` field containing the complete versioned DeviceSummary. The [broadcast Lambda](../lambdas/realtime/src/broadcast.ts) uses a paginated DynamoDB Query for the affected device. When a summary is present, it queries the catalog partition (`*`) in parallel. It sends a detail invalidation to that device’s subscribers and, only when `summary` is present, a snapshot to catalog subscribers. Both WebSocket frames carry the original message ID.

| Event | Subscription | Refresh |
| --- | --- | --- |
| `device.summary.updated` | `*` | Replace one device locally using `data` |
| `device.detail.updated` | Matching device ID | [DeviceStatus and conditional DeviceHistory](api.md#admin-refresh-cycle) |

A detail frame tells the client which resource to fetch.

```json
{ "id": "fd527b10-723e-46ae-b99a-3972764e5668", "type": "device.detail.updated", "deviceId": "sgr-02" }
```

A new telemetry reading or a reconciled change to mode or freeze reason affects both views. Command creation, expiry, failure and results that leave the summary unchanged affect only detail. A recorded event and its simulated notification also affect only detail. Duplicate MQTT writes produce no new rows. Replacing an expired command produces a single detail update.

The summary WebSocket event includes all [DeviceCatalog fields](api.md#graphql-catalog) plus `modeName` and, for a reading, `readingId`. The client validates the full frame and retains only catalog fields. A device starts at version zero. New readings and reconciled mode or freeze reason changes increment that device’s version even with SQS disabled. Changes confined to detail leave it unchanged.

```json
{
  "id": "fd527b10-723e-46ae-b99a-3972764e5669",
  "type": "device.summary.updated",
  "deviceId": "sgr-02",
  "version": 42,
  "data": {
    "id": "sgr-02", "version": 42, "locationName": "Punct demo Mănăștur",
    "latitude": 46.7555, "longitude": 23.5563,
    "mode": "active", "modeName": "Activ", "freezeReason": null,
    "latestReading": {
      "readingId": "3b86a59e-2b12-487d-bd1f-5d305198ff01", "fillPercent": 75, "incidentLocked": false,
      "measuredAt": "2026-12-20T15:00:00.000Z"
    }
  }
}
```

## Transactional outbox

With SQS configured, [DeviceChangeOutbox](../backend/src/infrastructure/database/device-change-outbox.ts) inserts one row per changed device transaction with a unique ID, device ID and optional summary into `device_change_outbox` in the same PostgreSQL transaction as the change. For changes affecting the catalog, the same transaction advances the version and captures the [device_summaries view](../backend/src/infrastructure/database/migrations/012-version-device-summary.ts) as JSON. GraphQL reads project the selected fields directly from the source tables. [Outbox tests](../backend/test/infrastructure/device-change-outbox.it.ts) compare complete catalog summaries with the saved payloads. Retries reuse the saved payload. Migration 012 populates pending summary rows from the state at upgrade time. A failed insert rolls back the write. A failed commit leaves no notification. With no queue URL, the backend skips both inserts and delivery. Previously queued rows remain available when SQS is enabled again. Migration 013 drops the redundant `event_type` column. Existing outbox rows have no shared transaction identifier, so they retain their individual IDs and can trigger an extra detail refresh during the upgrade. The Lambda accepts older queued summary and detail messages. Upgrade the backend and realtime stack together.

One background loop per backend process checks for work every 500 ms when idle and drains ready rows sequentially. An atomic update with `FOR UPDATE SKIP LOCKED` reserves a row for ten seconds. The loop releases the database connection before sending to SQS. It deletes the row only after SQS accepts the message. On failure it logs a warning, waits two seconds and continues. Failed or interrupted deliveries become eligible when the reservation expires.

This provides at-least-once publication to SQS while the database persists and the queue eventually recovers. A crash between send and deletion may produce a duplicate with the same event ID. Ordering is not guaranteed. Catalog clients compare versions per device. The outbox covers the producer, and disconnected WebSocket clients still need to resynchronize. During prolonged outages pending rows accumulate. Check the backlog with `SELECT count(*) FROM device_change_outbox`.

## WebSocket delivery

The [realtime overlay](../compose.realtime.yaml) adds the consumer to the [local launch](#full-websocket-stack). After queue creation, [realtime-init](../lambdas/realtime/provision.mjs) creates the connections table, bundles four TypeScript handlers, configures the WebSocket routes and links the queue to Lambda. It reuses existing resources on repeated starts. The two init containers exit successfully once provisioning finishes.

Nginx exposes only `/ws` on loopback port 8081 and forwards the query string to Floci's generated API. A detail screen subscribes with `?deviceId=sgr-01`. The catalog uses the reserved `?deviceId=*` subscription to receive summary changes for all devices. The [realtime functions](../lambdas/realtime/src) share one DynamoDB table.

| Trigger | Handler | Responsibility |
| --- | --- | --- |
| `$connect` | `connect.ts` | Store the connection and initial device ID from the query string. |
| `$disconnect` | `disconnect.ts` | Remove the connection. |
| `subscribe` | `subscribe.ts` | Replace the subscription on an existing socket with a message such as `{"action":"subscribe","deviceId":"sgr-02"}`. |
| SQS | `broadcast.ts` | Forward changes to matching connections through the management API and remove stale connections. |

The client should decode binary JSON frames, refresh device state on reconnect and tolerate duplicate notifications.

The [connections setup](../lambdas/realtime/connections.mjs) keeps `connectionId` as the table key and creates the `deviceId-index` global secondary index on new or existing tables. The index partitions by `deviceId`, sorts by `connectionId` and projects only keys. Provisioning waits for the index to become active before deploying the consumer.

## Reconnection and recovery

```mermaid
sequenceDiagram
    participant UI as Active view
    participant API as HTTP API
    participant WS as WebSocket
    WS--xUI: Connection lost
    loop While disconnected
        UI->>API: Refresh every two seconds
        UI->>WS: Retry with backoff
    end
    WS-->>UI: Connected
    UI->>API: Refresh snapshot and stop polling
    WS-->>UI: Summary or detail update
```

The [client](../frontend/src/features/devices/api/deviceUpdates.ts) doubles retry delays from one second to 30 seconds. On the catalog, an HTTP snapshot wins a version tie. Ignore older snapshots and duplicate frames. On a device page, coalesce notifications during a read into one follow-up refresh. See [ADR 002](decisions/002-device-updates.md) and [ADR 006](decisions/006-transactional-outbox.md).

## Limitations

Index reads are eventually consistent. Immediately after a connect, subscription change or disconnect, broadcast can briefly see the previous membership. The frontend refreshes on connection and reconnection. A change missed during propagation can remain unseen until another update or refresh.

Floci state is disposable. Use the full Compose down and up commands after restarting Floci to regenerate the proxy configuration and recreate resources. PostgreSQL and simulator data remain in their normal volumes. This local demo trusts device IDs. A deployment would need authorized subscriptions.
