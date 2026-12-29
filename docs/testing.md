# Testing

Use Node.js 24 and Docker Compose with support for `!override`. Run commands from the repository root unless a section specifies another directory. Use a clean checkout for `npm ci`.

## Backend and frontend checks

```sh
npm --prefix backend ci
npm --prefix backend test
npm --prefix frontend ci
npm --prefix frontend test
npm --prefix frontend run build
```

[Backend tests](../backend/test/features) mirror the features and operations in `backend/src/features`. Each feature has an application fixture for PostgreSQL scenarios. Keep integration tests (`*.it.ts`), rule tests (`*.rules.test.ts`) and handler tests (`*.handler.test.ts`) in the corresponding operation directory. Keep controller and subscriber tests in `http` and `mqtt`. Use [support](../backend/test/support) for helpers shared across features.

| Feature | Application operations | Adapters |
| --- | --- | --- |
| [Commands](../backend/test/features/commands/application) | Create, get status, finalize, expire pending, republish pending | REST, GraphQL, MQTT, expiry worker |
| [Devices](../backend/test/features/devices/application) | List devices, get detail, update owner language | REST, GraphQL |
| [Events](../backend/test/features/events/application) | Record an event, get notifications | GraphQL, MQTT |
| [Telemetry](../backend/test/features/telemetry/application) | Record telemetry | MQTT |

The test build compiles TypeScript into `backend/.test-build`. Run one operation's fast tests or its integration tests with Docker running for the latter.

```sh
npm --prefix backend run test:build
node --test backend/.test-build/test/features/devices/application/update-owner-language/*.test.js
node --test backend/.test-build/test/features/devices/application/update-owner-language/*.it.js
```

The backend suite exercises the NestJS command API and MQTT message handling. The frontend suite covers machine states, WebSocket updates, polling fallback, command expiry and reading freshness using a simulated DOM and HTTP responses.

With Docker running locally, run the PostgreSQL 17 and Mosquitto integration suite.

```sh
npm --prefix backend run test:integration
```

Persistence tests use isolated databases with the production migrations and demo data. Each protocol test starts NestJS with its own database and Mosquitto broker to isolate persistent MQTT sessions. A test device confirms a Freeze command and replays a tamper event. The suite removes its containers afterward.

The backend unit suite includes [import and handler boundaries](../backend/test/architecture/features.test.ts). Run `npm --prefix frontend run check:boundaries` to isolate the frontend import checks from the full build.

## Device state recovery

Run `npm --prefix simulator test` with Node.js 24 to check SQLite upgrades, replay after restart and recovery from backend detail. The backend integration suite covers command expiry, ordering, database service restart and rollback of a reconciled reading with its outbox entry.

Both browser suites run [the reconciliation scenario](../frontend/tests/e2e/reconciliation.spec.ts). A network-isolated process applies a real Freeze to the stopped simulator’s SQLite volume before the deadline. The console observes expiry. Restarting the simulator restores the RetuRO status on the map and explains the expired command in both languages. The realtime variant also checks the summary frame.

## Frontend tests

Run `npm test --prefix frontend` for both Vitest suites. Each suite groups tests by feature or responsibility under [frontend/tests](../frontend/tests).

| Directory | Runtime and scope | Command from the repository root |
| --- | --- | --- |
| `unit` | Node.js for pure rules and architecture checks | `npm run test:unit --prefix frontend` |
| `integration` | jsdom for React pages, components, hooks and simulated realtime updates | `npm run test:integration --prefix frontend` |
| `e2e` | Chromium with polling | `npm run test:e2e --prefix frontend` |
| `e2e/incident.spec.ts`, `e2e/realtime.spec.ts` and `e2e/reconciliation.spec.ts` | Chromium with Floci and WebSocket delivery | `npm run test:e2e:realtime --prefix frontend` |

Shared factories and transport doubles live in [tests/support](../frontend/tests/support). Run `npm run test:coverage --prefix frontend` to measure the two Vitest suites against all TypeScript and TSX files in `src`. CI requires 90% lines, 90% statements, 85% functions and 80% branches. Open `frontend/coverage/index.html` locally or download the `frontend-coverage` artifact from CI. The coverage report excludes the browser suites.

## Browser tests

With Node.js 24 and Docker Compose with support for `!override`, run the following from `frontend/`.

```sh
npm ci
npx playwright install chromium --only-shell
npm run test:e2e
```

[Playwright](../frontend/tests/e2e/devices.spec.ts) drives Chromium through Nginx against the default polling stack. Only external map tile requests are blocked. The [runner](../frontend/scripts/run-e2e.sh) creates a unique Compose project with fresh volumes and a random loopback port. It tears the stack down on exit. On failure, inspect the trace under `frontend/test-results/polling/` or `frontend/test-results/realtime/`.

The default suite also covers [full bags and RetuRO](../frontend/tests/e2e/operations.spec.ts), [incidents and email](../frontend/tests/e2e/incident.spec.ts) and [offline recovery](../frontend/tests/e2e/recovery.spec.ts). The recovery test stops only the temporary simulator, reloads the operator page while a command is pending, waits for expiry and stale telemetry, then restarts the simulator. Filter a run with `npm run test:e2e -- recovery.spec.ts`.

Run `npm run test:e2e:realtime` from `frontend/` on a trusted Docker host. Floci uses the Docker socket to launch Lambda containers and has control of the Docker engine. The incident test exercises all three Admin operations and REST writes in both modes. The [two-client scenario](../frontend/tests/e2e/realtime.spec.ts) checks that the operator's changes reach the map without a catalog read. Playwright closes the map socket and delays its next handshake while HTTP polling takes over. Releasing the handshake verifies resynchronization and live delivery again.

## Queue and WebSocket integration

Use `./tests/integration/realtime/run.sh` from the repository root on a trusted Docker host. This test gives Floci control of Docker through the socket. Each run creates a unique Compose project so concurrent tests can delete and restore their own queues independently. The runner removes its containers, network, volumes and locally built images on exit. The [thirteen checks](../tests/integration/realtime/README.md) include subscription isolation and outbox recovery after queue removal and backend restart. The simulator stays off.

## Architecture and recovery

After installing backend and frontend dependencies, run the focused checks from the repository root with Node.js 24 and Docker.

```sh
npm --prefix backend run test:architecture
npm --prefix frontend run check:boundaries
npm --prefix frontend run test:unit -- tests/unit/architecture
npm --prefix backend run test:compatibility
node --test simulator/test/backup.test.js
bash tests/integration/mqtt/run.sh
```

[Project boundaries](../backend/test/architecture/projects.test.ts) check source imports and cycles across the four components. Negative fixtures exercise cross-project imports, simulator dependencies and Lambda isolation.

The [upgrade suite](../backend/test/compatibility/upgrade.test.ts) reconstructs PostgreSQL schemas 008, 012 and 014 from migrations, then seeds telemetry, pending and applied commands, incidents, email and, where available, outbox data. It exercises transactional failure, upgrade, service restart and recovery from a pre-upgrade dump in another database. It rechecks historical data before applying the current migrations again. This verifies database rollback by restore. It does not certify old binaries against newer schemas.

The [SQLite test](../simulator/test/backup.test.js) restores device state, queued events and command replay data. These are separate backups. For recovery, stop writers and preserve both stores at a consistent point. If the restored backend lacks a command that the simulator still reports, it accepts fresh readings and rejects the unverified mode. Check the [reconciliation rules](decisions/007-device-state-reconciliation.md) and reconcile the device with a new confirmed command before resuming operation.

The [MQTT test](../tests/integration/mqtt/run.sh) stops Mosquitto until a Freeze expires, then requires fresh telemetry and successful Freeze and Unfreeze after reconnection. It also bootstraps a fresh SQLite store against a paused device and checks that readiness returns HTTP 503 when PostgreSQL stops. It uses a private Compose project and a random loopback port. The [Floci suite](../tests/integration/realtime/README.md) also tests Lambda errors, visibility retries and corrected redelivery on isolated test queues. It does not add a dead-letter queue to the demo.

## CI/CD

See [CI and demo delivery](ci-cd.md) for the event matrix, local validation commands, failure diagnostics and instructions for running the prebuilt demo.
