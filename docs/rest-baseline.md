# REST read baseline

[Migration stage 1](graphql-migration.md#1-capture-the-rest-baseline) captures the existing backend before introducing GraphQL. No runtime changes are needed.

The stage results below are historical. See the [unified read repository](#unified-read-repository) for the last dual-read measurements.

## Consumers at stage 1

Paths below are relative to the backend. The browser and packaged demo use the Nginx prefix `/api`.

| GET path | Original consumers |
| --- | --- |
| `/devices` | [Map and operator list](../frontend/src/features/devices/api/devices.ts), [Compose readiness](../compose.yaml), [packaged demo](../.github/scripts/verify-demo.sh), [realtime verification](../tests/integration/realtime/verify.mjs), README quick start |
| `/devices/:deviceId` | [Operator detail and command reconciliation](../frontend/src/features/admin/state/useDeviceDetail.ts), [simulator bootstrap](../simulator/src/main.js) via Compose, MQTT and realtime checks, packaged demo |
| `/devices/:deviceId/commands/:commandId` | [MQTT checks](../tests/integration/mqtt/run.sh), packaged demo and compatibility clients |
| `/devices/notifications` | Compatibility clients. The console reads mail from device detail. |

The original status and inbox compatibility promise was superseded in [stage 7](api.md#compatibility). The browser routes and REST writes remain unchanged.

## Reproduce

The historical measurements used a development harness that compared REST and GraphQL. The current [GraphQL tests](../backend/test/baseline/graphql.it.ts) retain the original response expectations. To measure the current API, use the commands below.

With Node.js 24, backend dependencies installed and Docker running, run these sequentially from the repository root. Both scripts rebuild the same test directory.

```sh
npm --prefix backend run test:integration
npm --prefix backend run bench:graphql
```

The [current GraphQL contract tests](../backend/test/baseline/graphql.it.ts) check HTTP status and JSON against [fixed expectations](../backend/test/baseline/expected.ts). The [fixture](../backend/test/baseline/reads.fixture.ts) uses the NestJS GraphQL endpoint, handlers and repositories with a disposable migrated PostgreSQL 17 database. No MQTT, simulator, expiry worker or live demo data participate.

The catalog includes a missing reading, a full bag and a locked door. The detail case includes an event, translated mail and a pending command with a fixed future deadline. Individual lookups cover pending, applied, failed and expired commands. In the historical REST baseline, missing or mismatched IDs returned 404. Detail, inbox and command successes carried no-store. The catalog controller had no explicit cache header.

## Local measurements

Node.js 24.13.0 on macOS arm64, Docker PostgreSQL 17 Alpine. Each run uses ten warm-up requests followed by 100 sequential loopback HTTP reads. The [current GraphQL benchmark](../backend/test/baseline/graphql.bench.ts) counts PostgreSQL client calls during warm-up and removes instrumentation before timing. Latency ends when the full body arrives, before JSON parsing. Bytes exclude headers.

| GET path | Body bytes | SQL calls per request | Median (runs 1 / 2) | p95 (runs 1 / 2) |
| --- | ---: | ---: | ---: | ---: |
| `/devices` | 736 | 1 | 0.59 / 0.56 ms | 1.09 / 1.12 ms |
| `/devices/sgr-03` | 960 | 7 | 1.98 / 1.99 ms | 2.19 / 4.56 ms |

Detail uses four SELECTs plus BEGIN, SET TRANSACTION and COMMIT. Compare GraphQL on the same host and fixture with equivalent fields, including its response envelope in byte counts. Repeat both runs together. These small local samples exclude Nginx and concurrent traffic and serve as reference values only.

## Stage 3 catalog comparison

The historical benchmark ran twice from the repository root. The benchmark now reads the [frontend operation](../frontend/src/features/devices/api/devices.graphql) and compares both responses with the same three fixed summaries. The table uses the stage 1 method and excludes request bytes.

| Catalog | Response bytes | SQL calls per request | Median (runs 1 / 2) | p95 (runs 1 / 2) |
| --- | ---: | ---: | ---: | ---: |
| GET /devices | 736 | 1 | 0.60 / 0.58 ms | 1.22 / 1.00 ms |
| POST /graphql | 757 | 1 | 0.89 / 0.83 ms | 1.41 / 1.17 ms |

Both views request the entire WebSocket summary for reconciliation. The GraphQL response envelope adds 21 bytes. Median latency increased by 0.29 and 0.25 ms locally. This selection saves no SQL calls or response bytes.

## Stage 4 detail comparison

The historical benchmark ran twice on the same fixtures. The [detail operations](../backend/test/baseline/detail-queries.ts) cover the full console response and the five fields needed to initialize the simulator. Both consumers still use REST in stage 4.

| Read | Response bytes | SQL calls per request | Median (runs 1 / 2) | p95 (runs 1 / 2) |
| --- | ---: | ---: | ---: | ---: |
| GET /devices/sgr-03 | 960 | 7 | 2.02 / 2.01 ms | 2.72 / 3.39 ms |
| GraphQL Detail | 998 | 7 | 2.37 / 2.32 ms | 3.12 / 2.68 ms |
| GraphQL Bootstrap | 115 | 4 | 1.34 / 1.33 ms | 1.55 / 1.84 ms |

Full detail still runs four SELECTs. The GraphQL envelope and explicit null reasonCode add 38 bytes. Bootstrap selects id, mode, freezeReason, modeVersion and lastModeCommandId. It skips the command, event and mail SELECTs while retaining the summary read and three transaction statements. Response sizes exclude request bodies and headers. The catalog still uses one SQL call in both transports.

## Stage 5 Admin refresh

The historical benchmark ran twice on the fixed device with one event, one translated email and one pending command. The benchmark uses the [Admin operations](../frontend/src/features/devices/api/devices.graphql) with their referenced fragments and the same variables as the browser. Body sizes are uncompressed and exclude HTTP headers and URLs.

| Operation | Request bytes | Response bytes | SQL calls | Median ms (runs 1 / 2) | p95 ms (runs 1 / 2) |
| --- | ---: | ---: | ---: | ---: | ---: |
| REST GET /devices/sgr-03 | 0 | 960 | 7 | 2.06 / 1.99 | 2.47 / 2.32 |
| DeviceDetail | 669 | 1051 | 7 | 2.55 / 2.52 | 3.02 / 3.25 |
| DeviceStatus | 432 | 593 | 5 | 1.88 / 1.90 | 2.04 / 2.52 |
| DeviceHistory | 335 | 507 | 6 | 1.99 / 2.06 | 2.46 / 2.64 |

A normal poll reduces the response by 367 bytes (38.2%) and saves two SQL calls. Its request and response together use 1,025 bytes, 65 more than REST on this small fixture. The status payload remains independent of mail and event list sizes. Full detail includes the revision token, which adds 53 bytes to the stage 4 GraphQL response.

When history changes, the two sequential reads cost 11 SQL calls and 1,100 response bytes combined. A revision mismatch adds a full refresh. Each operation includes three transaction statements. The summary SELECT also checks both bounded history windows when historyRevision is selected. Driver call counts do not measure that internal database work.

## Stages 5.1 and 5.2 shared Device type

The [PostgreSQL integration tests](../backend/test/baseline/catalog.it.ts) count one driver call for a list selecting metadata, latest command, events, notifications and historyRevision with both 3 and 100 devices. The larger fixture adds 97 devices with separate incidents and emails. The test compares each extra email with its parent and event. This measures round trips only. The database still performs indexed lookups for each row.

With the shared DeviceSummary fragment the four response sizes remain unchanged on the original fixtures. DeviceDetail, DeviceStatus and DeviceHistory now send 708, 477 and 329 request bytes respectively. DeviceStatus therefore transfers 1,070 body bytes in both directions combined on the small fixture. The extra fragment text accounts for the increase over stage 5.

## Single-statement detail experiment

Before unification, the detail reader used an explicit repeatable-read transaction. The experiment ran against a temporary PostgreSQL 17 database with the existing HTTP endpoints. A test-only adapter reused the [catalog SQL](../backend/src/features/devices/infrastructure/postgres-device.repository.ts), replacing the final ordering and list limit with `WHERE summary.id = $1` and binding the requested ID. It selected the same metadata and optional sections as the original detail reader. The catalog query budget applies only to lists.

The comparison used the [baseline fixtures](../backend/test/baseline/reads.fixture.ts), then added 26 newer incidents with 500-character email bodies to fill the 25-entry windows. Each case used ten warm-up pairs and 100 measured pairs, alternating which implementation ran first. Timings cover loopback HTTP through body receipt. Both paths returned equal JSON and HTTP statuses for the three demo devices and a missing ID.

| Read | SQL calls original → prototype | Median ms with one event, original → prototype | Median ms with 25 events, original → prototype |
| --- | ---: | ---: | ---: |
| REST detail | 7 → 1 | 1.99 → 0.90 | 2.13 → 1.45 |
| DeviceDetail | 7 → 1 | 2.52 → 1.39 | 2.72 → 2.01 |
| DeviceStatus | 5 → 1 | 1.80 → 1.02 | 1.77 → 1.07 |
| DeviceHistory | 6 → 1 | 1.95 → 1.01 | 2.26 → 1.81 |
| Bootstrap | 4 → 1 | 1.22 → 0.62 | 1.19 → 0.63 |

A second test held an advisory lock inside the candidate SELECT, committed a mail update from another connection and released the lock. The in-flight read returned the original mail and revision. The next read returned the new subject and revision. This agrees with [PostgreSQL 17 statement snapshot semantics](https://www.postgresql.org/docs/17/transaction-iso.html#XACT-READ-COMMITTED). Independent GraphQL operations still need historyRevision reconciliation.

## Unified read repository

The [PostgreSQL adapter](../backend/src/features/devices/infrastructure/postgres-device.repository.ts) now serves both `list` and `findById`. The [integration tests](../backend/test/baseline/graphql.it.ts) check the selected relations and [history tests](../backend/test/baseline/history.it.ts) pause a real detail query during a concurrent email update. The in-flight read sees the original subject and the next read sees the update.

Two local runs of the baseline benchmark on the original fixtures produced the following results. Each operation used one SQL call.

| Operation | Response bytes | Median ms (runs 1 / 2) | p95 ms (runs 1 / 2) |
| --- | ---: | ---: | ---: |
| REST catalog | 736 | 0.60 / 0.58 | 0.80 / 0.72 |
| GraphQL catalog | 757 | 0.85 / 0.84 | 1.23 / 1.15 |
| REST detail | 960 | 0.91 / 0.92 | 0.99 / 1.10 |
| GraphQL detail with equivalent fields | 998 | 1.37 / 1.33 | 1.90 / 2.20 |
| DeviceDetail | 1,051 | 1.50 / 1.39 | 2.13 / 1.87 |
| DeviceStatus | 593 | 1.09 / 1.12 | 1.35 / 1.40 |
| DeviceHistory | 507 | 1.00 / 0.97 | 2.47 / 1.19 |
| Bootstrap | 115 | 0.62 / 0.61 | 0.75 / 0.73 |

A status poll followed by a history refresh now costs two SQL calls. A revision mismatch adds a third call for full detail. Response sizes stayed unchanged. The local measurements do not establish throughput under load.

## Browser selections and pagination

Two local benchmark runs on the same three devices produced identical JSON body sizes. The catalog includes page metadata. Every operation below used one SQL call per request.

| Operation | Request bytes | Response bytes | Median ms (runs 1 / 2) | p95 ms (runs 1 / 2) |
| --- | ---: | ---: | ---: | ---: |
| DeviceCatalog | 348 | 752 | 0.96 / 1.04 | 1.45 / 1.62 |
| DeviceDetail | 615 | 871 | 1.69 / 1.37 | 9.69 / 1.78 |
| DeviceStatus | 403 | 452 | 1.37 / 1.07 | 2.30 / 1.37 |
| DeviceHistory | 329 | 507 | 0.99 / 0.93 | 1.92 / 1.54 |

A status poll transfers 855 body bytes in both directions combined, down from 1,070. The equivalent full GraphQL detail response still uses 998 bytes. The browser saves bytes by selecting fewer fields. Catalogs larger than 100 devices require additional sequential requests, each with its own PostgreSQL snapshot. Local latency varies between runs.
