# GraphQL migration history

These stages describe the development of v1.5.0. For the direct upgrade from v1.0.0, see the [release guide](releases.md#device-read-cutover) and the [current HTTP API](api.md).

Use GraphQL queries for application reads and REST for writes. Keep MQTT, the outbox, WebSocket messages and polling recovery unchanged. Mutations, subscriptions, analytics and new history endpoints are outside this migration.

| Original or operational route | Current API | Consumers |
| --- | --- | --- |
| GET /ready | Keep operational HTTP | Compose and packaged demo |
| GET /devices | `devicesConnection(first, after)` | Map and operator list |
| GET /devices/:deviceId | `device(id: ID!)` | Operator detail and simulator bootstrap |
| GET /devices/:deviceId/commands/:commandId | `command(deviceId: ID!, commandId: ID!)` | Command verification and status clients |
| GET /devices/notifications | `notifications` | Inbox clients |
| POST /devices/:deviceId/commands | Keep REST | Operator actions, including 202 acceptance and 409 with the pending command ID |
| PUT /devices/:deviceId/owner-language | Keep REST | Operator language preference |

## 1. Capture the REST baseline

[Stage 1 results, consumer inventory and reproduction steps](rest-baseline.md)

- Inventory callers in Compose, the simulator, frontend, CI, packaged demo and integration scripts. Record the original [compatibility commitments](api.md#compatibility).
- Create deterministic fixtures for missing readings, a full bag, a locked door, translated mail, missing devices and every command outcome. Include a command belonging to another device.
- Record response bytes, SQL calls per refresh and median and p95 latency for list and detail on the same fixtures over 100 warm requests. Keep live simulator runs separate from parity tests.

**Exit** — Current tests pass and each read has a reproducible expected result. Save the measurement commands and results with the change.

## 2. Add the first GraphQL query

[Catalog endpoint, schema and limits](api.md#graphql-catalog)

- Add a NestJS GraphQL adapter at POST /graphql. Exercise it through Nginx at /api/graphql. Start with `devices` backed by the existing list handler. Keep REST running.
- Extend [architecture checks](../backend/test/architecture/features.test.ts) to classify graphql directories and enforce handler-only application access for resolvers. Keep framework imports out of domain and application code.
- Export a deterministic schema for client generation. Define timestamps, nullable readings and version fields explicitly. Test counters above the signed 32-bit range. Preserve no-store responses and bound query depth and cost.

**Exit** — A proxied query matches the REST catalog on fixed data. Invalid selections fail, oversized queries are rejected and architecture tests pass. No UI change yet.

## 3. Move the map and operator list together

[Measured catalog comparison](rest-baseline.md#stage-3-catalog-comparison)

- Generate TypeScript operation types against the schema and check for drift in CI. Use fetch with variables and AbortSignal. Reject responses with GraphQL errors even on HTTP 200. Keep Zod validation before updating view state.
- Switch the shared listDevices function. Start with one selection matching the existing WebSocket summary, including version and measuredAt. Preserve [version ordering and recovery](decisions/002-device-updates.md).
- Update browser mocks to match operation names and variables. Keep the REST implementation available through the previous revision for rollback.

**Exit** — Both views work with two-second polling, socket reconnects and late HTTP responses. The browser sends no catalog GET. Compare payload and latency with stage 1.

## 4. Add detail, command and inbox queries

[Query examples and errors](api.md#graphql-detail-status-and-inbox) · [Detail measurements](rest-baseline.md#stage-4-detail-comparison)

- Reuse the detail, command status and notification handlers. Preserve device ownership checks, ordering, existing list limits, translations, reasonCode and historical failureReason. Define stable error codes for missing devices and commands.
- Keep one consistent snapshot for detail reads. Initially return the full selection needed by the console. The [detail handler](../backend/src/features/devices/application/get-device-detail/get-device-detail.handler.ts) loads only selected sections for GraphQL. Measure SQL calls before claiming database savings.
- For narrower reads, pass optional section choices to the application layer and project them in the same SQL statement. Test fragments and directives if deriving choices from selections. Keep the catalog free of per-device detail queries.

**Exit** — Contract tests cover all four queries, nulls, missing IDs and mismatched command ownership. A simulator-only selection skips command, event and mail reads. Full detail remains consistent under concurrent updates.

## 5. Switch the operator detail screen

[Admin refresh cycle](api.md#admin-refresh-cycle) · [Measurements](rest-baseline.md#stage-5-admin-refresh)

- Change getDevice and map GraphQL errors to existing UI states. Preserve the full detail contract, including events and mail. Keep both REST writes and their existing error handling.
- Continue reconciling latestCommand from detail. Avoid a second command poll. Preserve pending IDs across reloads, expiry timers and the guard against reads started before submission.
- Exercise freeze, unfreeze, bag replacement, door incident, inspection and language changes in both polling and realtime modes.

**Exit** — Test 202, 409, applied, failed, expired, unknown device, partial responses and disconnect recovery. Confirm that failed refreshes preserve the last valid snapshot. Compare detail performance against stage 1 and investigate regressions before cutover.

## 5.1 and 5.2. Unify the Device type and batch list reads

The [shared Device type](api.md#shared-device-type) supports reusable fragments across list and detail queries. The four frontend operations share one document. The REST contracts and internal read models remain separate.

The [PostgreSQL tests](../backend/test/baseline/catalog.it.ts) verify a single SQL call per individual lookup and per catalog of 3 or 100 devices, per-device histories, aliases, directives, failure reasons and explicit cost-limit errors.

## 5.3. Add forward pagination

Stage 5.3 introduced the [paginated catalog](api.md#paginated-catalog) with `devicesConnection(first, after)` alongside `devices`. Use nodes for a list or edges for per-device cursors. The built-in clients still reconcile complete snapshots.

**Exit** — Check that the [PostgreSQL tests](../backend/test/baseline/catalog.it.ts) traverse 203 devices in pages of 100, 100 and 3, preserve ordering during insertions and issue one SQL statement per page. Reject invalid arguments and excessive page costs before accessing the repository.

## 6. Migrate operational consumers

- Add a readiness endpoint that checks database availability and required schema. Update [Compose](../compose.yaml) and packaged demo checks. Keep this operational HTTP probe after migration.
- Move [simulator bootstrap](../simulator/src/bootstrap.js) to a GraphQL URL and request id, mode, freezeReason, modeVersion and lastModeCommandId. Preserve validation, timeout and the existing SQLite restart shortcut.
- Update [demo verification](../.github/scripts/verify-demo.sh), MQTT and realtime scripts, browser tests and quick-start examples. Check GraphQL errors as well as HTTP status.

**Exit** — Verify fresh volumes, restart with persisted state, bootstrap against an existing paused device, unavailable database and packaged demo startup. Only explicit compatibility tests still call legacy reads.

## 7. Retire legacy reads in a breaking release

The [migration guide](api.md#device-read-migration) maps all four retired routes and explains error handling. The [protocol tests](../backend/test/protocol/device-protocol.it.ts) check that those routes return 404, readiness returns 200 and GraphQL serves command status and inbox data.

**Exit** — Run the [test matrix](testing.md), including backend architecture, integration and compatibility tests, frontend build and both E2E modes, MQTT, realtime and packaged demo checks. Verify the two REST writes still work with GraphQL-only application reads.

## 8.1. Separate GraphQL errors and validate simulator configuration

The [Admin refresh cycle](api.md#admin-refresh-cycle) preserves the last valid device on HTTP failures. The [simulator](../simulator/src/bootstrap.js) rejects a legacy-only backend configuration to avoid initializing an existing machine in active mode by mistake. Standalone mode remains available when both settings are absent.

## 8.2 and 8.3. Unify the read model and SQL projections

The [device repository](../backend/src/features/devices/infrastructure/postgres-device.repository.ts) applies the same selection to list, page and ID reads. Only list operations take pagination options. The GraphQL schema and WebSocket payload stay unchanged.

The [PostgreSQL tests](../backend/test/baseline/graphql.it.ts) check execution plans for ID and cursor reads, a single telemetry subquery for overlapping selections and [consistent detail during a concurrent update](../backend/test/baseline/history.it.ts). The [GraphQL benchmark](../backend/test/baseline/graphql.bench.ts) verifies one SQL call per built-in operation.

## 8.4. Narrow browser selections

The [browser operations](../frontend/src/features/devices/api/devices.graphql) share DeviceCore. The catalog adds map and reconciliation fields. Admin adds the preference, latest command and revision. DeviceDetail combines status and history. The [measurements](rest-baseline.md#browser-selections-and-pagination) cover the actual query documents.

## 8.5. Share projections and test documents

Standalone reads and device relations share [command and notification SQL](../backend/src/infrastructure/database/read-projections.ts). The benchmark and simulator read the same [bootstrap document](../simulator/src/bootstrap.graphql). Separate integration suites cover [contracts and selection](../backend/test/baseline/graphql.it.ts), [history consistency](../backend/test/baseline/history.it.ts) and [catalog pagination](../backend/test/baseline/catalog.it.ts).

## 8.6. Page through the browser catalog

The [catalog client](../frontend/src/features/devices/api/devices.ts) follows opaque cursors in pages of 100. A failed page preserves the last complete catalog. [Frontend tests](../frontend/tests/integration/devices/useDevices.spec.ts) cover page assembly and invalid cursors. [Realtime tests](../frontend/tests/integration/realtime/deviceUpdates.spec.ts) cover updates between pages.

## 8.7. Retire the unpaginated catalog

The schema and resolver now expose only [devicesConnection](api.md#paginated-catalog) for catalog reads. Clients still using `Query.devices` must migrate before deploying this backend. The browser from stage 8.6 already uses the connection. The [demo check](../.github/scripts/verify-demo.sh) verifies all three nodes and the end of the catalog.

The [validation tests](../backend/test/features/devices/graphql/devices.test.ts) reject the removed field before any repository call. The [catalog tests](../backend/test/baseline/catalog.it.ts) compare all 203 IDs across three pages with PostgreSQL ordering and check one SQL statement per page.

## Rollback

Restore the complete [v1.0.0 stack and REST clients](releases.md#device-read-cutover) together. The release keeps the database schema and MQTT protocol unchanged.
