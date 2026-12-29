# System architecture

## Overview

SGR Monitoring connects a React frontend, a NestJS backend, and a Node.js simulator. The browser reads machine status and submits operator commands over HTTP. The simulator exchanges telemetry, commands, results, and events with the backend through Mosquitto.

```mermaid
flowchart LR
    Browser[React and Leaflet] -->|HTTP| Nginx[Nginx]
    Nginx -->|GraphQL and REST| Backend[NestJS backend]
    Backend -->|SQL| Postgres[(PostgreSQL)]
    Backend <-->|MQTT| Broker[Mosquitto]
    Broker <-->|MQTT| Simulator[Node.js simulator]
    Simulator -->|GraphQL bootstrap| Backend
    Simulator -->|SQL| SQLite[(SQLite)]
```

## System components

The map and operator console share a [GraphQL catalog](api.md#graphql-catalog). The operator detail view uses GraphQL. Commands and language changes use REST. Nginx serves both views and forwards requests to NestJS. PostgreSQL holds the reconciled operating mode and command history. Each simulated machine keeps its own operational state in SQLite. An optional [delivery path](realtime.md) adds an outbox, SQS, Lambda, DynamoDB and API Gateway in Floci.

## Backend

The backend uses feature-first Clean Architecture in one NestJS application. Start in [features](../backend/src/features) and open the module for the operation you want to change. Each feature owns its wiring, application contracts and adapters. [AppModule](../backend/src/app.module.ts) brings the four modules together.

Each feature uses the folders it needs.

| Folder | Responsibility |
| --- | --- |
| `domain` | Pure types and rules such as command ID validation. |
| `application` | Use cases and contracts for storage and publishing. Depends only on application and domain code. |
| `graphql` | Resolvers delegate to feature handlers. AppModule assembles the root fields for the [shared endpoint and schema](../backend/src/shared/graphql). |
| `http` | REST controllers, request parsing and HTTP response mapping. |
| `mqtt` | Incoming message parsing, dispatch to application operations and event acknowledgments. |
| `infrastructure` | Feature-specific SQL and outbound command publishing. |

The shared [database](../backend/src/infrastructure/database) and [MQTT](../backend/src/infrastructure/mqtt) modules manage connections, migrations and broker subscriptions. [Shared contracts](../backend/src/shared) contain the machine mode, command status and notification types and the MQTT client interface used by subscribers.

The [architecture tests](../backend/test/architecture/features.test.ts) check import directions within features and reject direct imports between features, including type-only dependencies. Run them with the backend unit suite. REST controllers, GraphQL resolvers and MQTT subscribers call application handlers through `execute`. Architecture tests also flag direct adapter imports of application repositories, runtime imports in rules and common SQL statements in handlers.

### Command, handler and rules

Group each operation under its feature's `application` directory. A command describes a write and a query describes a read. Parameterless operations such as listing the catalog or replaying pending commands use `execute()` directly. Handlers coordinate work through application contracts. Rules make decisions on supplied values and can be tested without NestJS or PostgreSQL. HTTP adapters map typed outcomes to [stable API errors](../backend/src/shared/http/api-errors.ts). MQTT adapters validate the wire format and provide receipt timestamps.

For example, the telemetry subscriber decodes UTF-8, checks the payload shape and normalizes timestamps without losing fractional precision. [RecordTelemetryHandler](../backend/src/features/telemetry/application/record/record-telemetry.handler.ts) checks the fill percentage against the inclusive 0–100 range before persistence. The repository inserts once per device and reading ID and marks the summary changed only after a new insert.

See [real-time updates](realtime.md) for queue configuration, delivery and recovery.

### Repository naming

Application contracts live in each feature's `application` directory. For repositories injected directly, an abstract class doubles as the NestJS token. The events write path injects [EventUnitOfWork](../backend/src/features/events/application/event-unit-of-work.ts) instead. Each transaction gets its own [EventRepository](../backend/src/features/events/application/event.repository.ts) bound to the selected device and database connection.

The commands module uses `useExisting` so `CommandRepository`, `CommandReader` and `CommandFinalizer` share one PostgreSQL instance. The GraphQL command resolver and MQTT result subscriber each depend on the single operation they need. The publisher remains a separate contract.

### Features

| Module | Responsibility |
| --- | --- |
| [devices](../backend/src/features/devices) | Serves the paginated GraphQL catalog and detail. The built-in catalog selection includes the machine location, reconciled mode and Freeze reason, and the most recent reading by `measuredAt`. `latestReading` is `null` until the first valid reading. |
| [telemetry](../backend/src/features/telemetry) | Validates and stores MQTT readings, including whether an incident has stopped collection. PostgreSQL deduplicates readings by `(deviceId, readingId)`. |
| [commands](../backend/src/features/commands) | Persists commands before publishing them and allows one pending command per machine. A timely `setMode` success reconciles the mode when finalizing the command. Expiration frees the slot for the next command. |
| [events](../backend/src/features/events) | Deduplicates events by `(deviceId, eventId)` and stores the simulated email for a new tamper incident in the same database operation. The GraphQL `notifications` query exposes the inbox. |

### Device list and detail

The [GraphQL schema](../backend/schema.graphql) uses one Device type for the catalog and individual lookups. The [read contract](../backend/src/features/devices/application/device.repository.ts) uses one `DeviceReadModel` and one `DeviceSelection` for both fields. Each row has an ID for identity and cursor generation. Other properties are absent unless requested. A selected nullable field can be null. `DeviceListOptions` carries the limit and optional cursor ID separately. One [DevicesResolver](../backend/src/features/devices/graphql/devices.resolver.ts) evaluates [selections](../backend/src/features/devices/graphql/device-selection.ts) for the paginated catalog and detail. It delegates list reads to GetDevicesHandler and ID lookups to GetDeviceDetailHandler.

The [device read repository](../backend/src/features/devices/infrastructure/postgres-device.repository.ts) selects columns from `devices` using a fixed mapping of field names to SQL expressions. It joins the device mode lookup only for `mode` or `modeName`. It reads telemetry only for `latestReading`. The outbox retains the complete `DeviceSummary` from the `device_summaries` view. A single PostgreSQL statement gives each page one snapshot. Separate ordered subqueries avoid multiplying event and notification rows. PostgreSQL still performs work per device. The number of client round trips stays constant per page. The [SQL projections](../backend/src/features/devices/infrastructure/device-projections.ts) are shared with individual reads.

The [paginated catalog](api.md#paginated-catalog) uses GetDevicesHandler. The resolver decodes a versioned cursor into a device ID. PostgreSQL applies `WHERE d.id > $1 ORDER BY d.id LIMIT $2` with bound values. One extra row determines hasNextPage. Both nodes and edges share the same projected rows and one SQL call. The browser requests 100 nodes at a time. Each page has its own database snapshot. After all pages arrive, the browser reconciles them with the latest WebSocket versions before replacing the list.

The [shared SQL projections](../backend/src/infrastructure/database/read-projections.ts) keep command status and notification fields consistent across standalone queries and device relations. The inbox and per-device histories use the same [limit](../backend/src/shared/domain/history.ts).

The public map and operator list use the summary query. Selecting a device in the operator list opens its detail screen and stops list updates. The [Admin queries](api.md#admin-refresh-cycle) load a complete snapshot once and refresh the status independently of events and simulated emails.

[GetDeviceDetailHandler](../backend/src/features/devices/application/get-device-detail/get-device-detail.handler.ts) calls `findById` on the same [DeviceRepository](../backend/src/features/devices/application/device.repository.ts) that serves `list`. The bound predicate `WHERE d.id = $1` selects one device. An unknown ID returns null. GraphQL chooses the sections to include. Each history contains up to 25 entries per device. All sections share one PostgreSQL statement snapshot, so the [unified repository](rest-baseline.md#unified-read-repository) needs no explicit read transaction. Independent reads still need revision checks.

[UpdateOwnerLanguageHandler](../backend/src/features/devices/application/update-owner-language/update-owner-language.handler.ts) accepts Romanian and English. Its dedicated writer changes the preference and queues a detail update in one transaction. Saving the same value again produces no update. This operation leaves pending commands untouched.

### Commands

1. [CreateCommandHandler](../backend/src/features/commands/application/create/create-command.handler.ts) validates the requested mode and freeze reason with [CreateCommandRules](../backend/src/features/commands/application/create/create-command.rules.ts). The rules supply the ten-second lifetime. PostgreSQL uses its own clock to compute the deadline under lock and enforces the same duration with a constraint. A conflict returns the existing ID when available and skips publishing.
2. [PostgresCommandRepository](../backend/src/features/commands/infrastructure/postgres-command.repository.ts) locks the device through [CommandTransactions](../backend/src/infrastructure/database/command-transactions.ts). New command requests can expire a previous command under the same lock. The GraphQL fields `command` and `device.latestCommand` read the committed status without locking the device or changing command state. A partial unique index enforces one pending command per device.
3. After commit, the publisher sends the stored ID and deadline. A publish failure leaves the command pending. At startup [CommandsModule](../backend/src/features/commands/commands.module.ts) waits for MQTT subscriptions before recovering unexpired pending commands.
4. The result subscriber forwards the MQTT receipt time to [FinalizeCommandHandler](../backend/src/features/commands/application/finalize/finalize-command.handler.ts). Under the device lock, the rules accept a pending command only before its deadline. An applied mode change updates the machine in the same transaction. The database checks eligibility again on write. The [protocol](device-protocol.md#commands-and-results) defines the deadline and how late results are handled.

[Expiry rules](../backend/src/shared/application/expire/expire-command.rules.ts) are shared by command creation and the [expiry worker](../backend/src/features/commands/infrastructure/command-expiry.worker.ts). The worker starts after MQTT recovery and waits 500 ms between passes. Each pass selects up to 50 overdue devices using the database clock. A separate transaction per device rechecks the deadline under lock and writes the expired status and detail outbox entry together. Locked devices and commands with an in-flight result are deferred to a later pass. A new command request instead releases the lock, waits for an in-flight result and retries. Shutdown stops the timer and waits for active work.

Run one backend instance. The persistent MQTT session uses a fixed client ID. The in-memory tracker lets expiry wait for a result already received by that process. Additional replicas would need coordinated session ownership and a shared way to order results against expiry.

### Events

[DeviceEventsSubscriber](../backend/src/features/events/mqtt/device-events.subscriber.ts) validates the MQTT envelope and passes a [RecordDeviceEventCommand](../backend/src/features/events/application/record/record-device-event.command.ts) to the [handler](../backend/src/features/events/application/record/record-device-event.handler.ts).

1. [PostgresEventUnitOfWork](../backend/src/features/events/infrastructure/postgres-event-unit-of-work.ts) opens a transaction through the existing device change outbox. [PostgresEventRepository](../backend/src/features/events/infrastructure/postgres-event.repository.ts) checks the device and event type and attempts the insert in one SQL statement. A unique key prevents concurrent deliveries from inserting twice.
2. Only a new event reaches [RecordDeviceEventRules](../backend/src/features/events/application/record/record-device-event.rules.ts). A suspected tampering event with an owner address qualifies for notification. The handler builds both language versions and stores the simulated email through the same repository.
3. The handler marks the device detail as changed for every new event. The event, optional email and any outbox entry commit together. A failure rolls back the transaction.
4. The subscriber acknowledges recorded events and known duplicates after commit. Unknown devices, unknown types and failed writes receive no acknowledgment. The simulator retries unacknowledged events using the same ID.

## Frontend

Nginx serves the [React app](../frontend/src) and proxies `/api/` requests to NestJS. The [device update client](../frontend/src/features/devices/api/deviceUpdates.ts) loads a snapshot immediately and resynchronizes when the socket opens. The realtime Compose build sets `VITE_WEBSOCKET_URL`. When the URL is absent or the connection is down, the screen polls every two seconds. Reconnect delays double from one second to a maximum of 30 seconds.

The map and operator list apply only newer summaries for known devices and keep the other objects unchanged. A late HTTP snapshot cannot replace a newer socket update. Detail frames trigger DeviceStatus and, if the history revision changed, DeviceHistory. A detail event during a read queues one more refresh. Failed reads retry after two seconds. The command screen also refreshes after a POST and at the pending command deadline. If the worker has yet to commit, the screen schedules another check while the status remains pending.

- The public map at `/` uses React Leaflet to show the three machines. The list and the selected pin show the fill level, reading time, and reasons collection stopped. In both places, the latest reading is marked stale when it reaches 20 seconds old.
- The operator console at `/admin` lists the machines. React Router opens `/admin/devices/:id` and redirects legacy `/admin?device=:id` links. Select a machine to submit commands, follow results and view its event history and simulated inbox. The browser saves pending command IDs in session storage so it can resume tracking after a reload.

### Frontend module boundaries

`app` owns navigation and composes the three features. The map loads on demand. The catalog hook runs on the map and admin list. Opening a detail route replaces the catalog subscription with a subscription for that device.

- [devices](../frontend/src/features/devices) owns the device schemas, status rules, catalog state and update transport. Zod validates HTTP data and pushed summaries before reconciliation. Newer versions win. At equal versions an HTTP snapshot can replace the cached value and duplicate socket frames are ignored.
- [admin](../frontend/src/features/admin) owns operator actions. The detail hook retains the last complete snapshot until it can reconcile status and history. The command hook stores the pending ID per device in session storage. Only reads started after the ID became known can settle it.
- [map](../frontend/src/features/map) owns Leaflet, selection and stale reading indicators.
- [shared](../frontend/src/shared) contains the HTTP helper and global styles and stays independent of app and features.

Use relative imports for local files. Import another feature through its `index.ts`. Both admin and map can depend on devices. Compose interactions between admin and map in app. Within a feature, import implementations directly. Keep request code in `api`, pure rules and schemas in `model`, hooks in `state` and UI in `pages` or `components`.

Within a feature, files may import peers in their own layer and the additional layers below. The checker treats root-level `types.ts` and `paths.ts` as model files. Only external consumers use the feature's `index.ts`.

| Source | Other allowed layers in the same feature |
| --- | --- |
| `model` | None |
| `api` | `model` |
| `state` | `api`, `model` |
| `components` | `model`, `styles` |
| `pages` | `components`, `state`, `model`, `styles` |
| `index.ts` | All internal layers |

Keep private CSS Modules beside their component. Place CSS shared between a page and its children in the feature's `styles` directory. The checker follows imports from TypeScript, including type-only references. It does not parse CSS rules.

Run `npm run check:boundaries --prefix frontend` to check relative imports, re-exports, literal dynamic imports and cycles in production TypeScript. The build runs this check before TypeScript and Vite. Tests may access internal modules.

See [testing](testing.md) for browser scenarios, coverage and CI.

The browser requests the basemap directly from OpenStreetMap. The app displays attribution beside the map. [OpenStreetMap tile policy](https://operations.osmfoundation.org/policies/tiles/)

## Device simulator

The [simulator](../simulator/src) runs one instance per machine in one Node.js process with a shared MQTT client. The manager routes commands by device ID and advances each machine using its own fill profile. Collection runs in `active` mode when the fill level is at most 95% and there is no open incident. Each operator action clears or sets its own condition. Telemetry continues in every mode.

## Data persistence

| Docker volume | Contents |
| --- | --- |
| `postgres-data` | Device catalog, telemetry history, commands, events, simulated emails and pending outbox entries. |
| `simulator-data` | SQLite database with machine state, command results, and events awaiting confirmation. |

On startup, a machine without local SQLite state reads the mode snapshot using [DeviceBootstrap](api.md#operational-reads). A transition that raises an event records the new state and queues the event in one SQLite transaction. The simulator removes the event only after the backend confirms persistence. The delivery rules, topics, and payloads are documented in the [device protocol](device-protocol.md).

## Communication flows

### Command lifecycle

```mermaid
sequenceDiagram
    participant UI as Operator console
    participant API as Backend
    participant DB as PostgreSQL
    participant Device as Simulator
    UI->>API: Submit mode change
    API->>DB: Commit pending command and deadline
    API->>Device: Publish via MQTT
    API-->>UI: 202 and command ID
    alt Valid result received before deadline
        Device-->>API: Applied via MQTT
        API->>DB: Commit status and reconcile mode
    else No timely result
        API->>DB: Expire command without changing mode
    end
    UI->>API: Refresh device detail
    API-->>UI: Committed status
```

### Telemetry ingestion

```mermaid
sequenceDiagram
    participant Device as Simulator
    participant API as Backend
    participant DB as PostgreSQL
    participant UI as Map
    Device->>API: MQTT reading with ID and measurement time
    API->>DB: Validate and insert once
    alt New reading
        DB-->>API: Commit summary version and optional outbox row
    else Duplicate
        DB-->>API: No change
    end
    UI->>API: Query DeviceCatalog over HTTP
    API-->>UI: Latest reading by measurement time
```

The second diagram shows the default polling path. With realtime enabled the catalog can apply a pushed summary directly. Detail notifications trigger a new HTTP read.

## Reliability and failure handling

| Situation | Behavior |
| --- | --- |
| Device offline | Commands expire. A reading becomes stale after 20 seconds. |
| Duplicate MQTT delivery | Reading and event IDs prevent duplicate inserts. The simulator reuses saved command results. |
| Simulator restart | SQLite restores state and the queue of events awaiting acknowledgment. |
| Backend restart | Subscriptions start before replay of unexpired pending commands. |
| Queue outage | Pending outbox rows remain in PostgreSQL for retry. |
| WebSocket disconnect | Polling resumes. Reconnection triggers a fresh snapshot. |
| Out-of-order summaries | The catalog compares versions separately for each machine. |
| Late mode confirmation | The next valid mode report can restore map accuracy without reopening the expired command. |

## Architectural decisions

| Frontend | Backend |
| --- | --- |
| [001 · Feature boundaries](decisions/001-frontend-modules.md) | [004 · Backend organization](decisions/004-backend-architecture.md) |
| [002 · Active view updates](decisions/002-device-updates.md) | [005 · Command deadlines](decisions/005-command-lifecycle.md) |
| [003 · Stable operator URLs](decisions/003-device-navigation.md) | [006 · Transactional outbox](decisions/006-transactional-outbox.md) |

[007 · Device state reconciliation](decisions/007-device-state-reconciliation.md) explains how telemetry and command results share a per-device version while the catalog uses an independent summary version.

## Related documentation

[HTTP API](api.md) · [Device protocol](device-protocol.md) · [Real-time updates](realtime.md) · [Testing](testing.md)
