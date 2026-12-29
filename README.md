# SGR Monitoring

[![CI](https://github.com/florinpricopie/sgr-monitoring/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/florinpricopie/sgr-monitoring/actions/workflows/ci.yml)

Find a return machine that still accepts containers, then switch to the operator console to see why another one stopped. This local demo of Romania’s deposit-return system (SGR) simulates three machines at fictional locations in Cluj-Napoca.

[Quick start](#quick-start) · [Try the demo](#try-the-demo) · [Architecture](docs/architecture.md) · [Testing](docs/testing.md) · [Changelog](CHANGELOG.md)

## Screenshots

![Cluj-Napoca map with one available machine, one full bag and one suspected tampering incident](docs/screenshots/public-map.png)

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

| [Operator list](docs/screenshots/operator-list.png) | [Incident details](docs/screenshots/operator-console.png) |
| --- | --- |
| ![All three machines with current fill levels and collection status](docs/screenshots/operator-list.png) | ![Service door incident, simulated email and inspection action](docs/screenshots/operator-console.png) |

## Key features

- Track fill levels, reading times and the reasons collection stopped.
- Pause collection for a pickup, replace a full bag or investigate a service-door incident.
- Switch between Romanian and English. Choose the language of future simulated emails separately for each machine.
- Follow a command through confirmation, failure or expiry, even after reloading the operator page.

## Architecture

The browser uses GraphQL for the catalog and device details. The simulator also uses GraphQL to initialize missing local state. Operator commands and language changes use REST. The backend exchanges telemetry, commands and events with the simulator over MQTT. The default UI polls every two seconds.

**Breaking change in v1.5.0.** Clients built for v1.0.0 must move four REST reads to GraphQL. See the [request mapping](docs/api.md#device-read-migration) and [upgrade and rollback instructions](docs/releases.md#device-read-cutover).

The [optional realtime stack](docs/realtime.md) uses a PostgreSQL outbox and locally emulated AWS services to push changes over WebSockets. The UI resumes polling during disconnects.

## Quick start

For a tagged version, see [running a prebuilt release](docs/releases.md). To build from source with Docker and Compose, run this from the repository root.

```sh
docker compose up --build -d --wait
```

Open the [map](http://localhost:8080/) and [operator console](http://localhost:8080/admin) side by side. Select **EN** in each view for the labels below. The UI defaults to Romanian. OpenStreetMap tiles need internet access.

Check [backend readiness](http://localhost:3000/ready) and fetch the [GraphQL catalog](docs/api.md#graphql-catalog) from a terminal with curl and jq.

```sh
curl -fsS http://localhost:3000/ready
curl -fsS --json '{"query":"{ devicesConnection(first: 100) { nodes { id locationName mode } pageInfo { hasNextPage endCursor } } }"}' http://localhost:3000/graphql |
  jq -e 'if .errors != null then error("Catalog query failed") else .data.devicesConnection end'
```

The backend applies migrations and loads the demo machines. The simulator reports every five seconds. Stop with `docker compose down`. Docker volumes retain machine state, history and queued events between runs.

## Try the demo

In **Administration**, select **Details and commands** for a machine. Wait for **Applied** after each successful command. Use **All devices** to return to the list. Fill times assume fresh volumes.

1. **Replace a bag on `sgr-01`.** After about 30 seconds the fill level exceeds 95%. Select **Bag replaced** and watch collection resume on the map.
2. **Wait for pickup on `sgr-02`.** Once full (about 40 seconds from startup), select **Freeze · Waiting for RetuRO**, then **Bag replaced**. The bag empties but the machine stays paused until you select **Unfreeze**.
3. **Investigate an incident on `sgr-03`.** If full, replace the bag first. Select **Română** under **Language for future emails**, then **Simulate door opening** while the machine is available. Open the message in **Simulated emails** to compare the English translation with the original. Select **Confirm inspection** to clear the incident.
4. **Watch an outage.** On an available machine with a fresh reading, run `docker compose stop simulator` and immediately select **Freeze**. The command expires after ten seconds. The map marks the reading **Stale data** at 20 seconds. Run `docker compose start simulator` to resume reporting.

## Technology stack

| Component | Technologies |
| --- | --- |
| Map and console | React, TypeScript, Leaflet, Nginx |
| API and messaging | NestJS, PostgreSQL, Mosquitto |
| Simulated machines | Node.js, SQLite |
| Optional local delivery | Floci emulating SQS, Lambda, DynamoDB and API Gateway |

## Documentation

- [System architecture](docs/architecture.md) and [design decisions](docs/architecture.md#architectural-decisions)
- [HTTP API](docs/api.md) and [MQTT device protocol](docs/device-protocol.md)
- [GraphQL catalog](docs/api.md#graphql-catalog) and [migration history](docs/graphql-migration.md)
- [WebSocket setup and recovery](docs/realtime.md)
- [Tests, CI and packaged demo](docs/testing.md)

## Scope and limitations

Run this proof of concept on a trusted local machine. The API has no authentication. Anyone with access can submit commands and read simulated emails. Use a single backend instance. The optional realtime setup requires Docker socket access for Lambda containers and works without an AWS account.

An expired command means the backend received no valid result in time. The machine may still have applied it. The next valid mode report corrects the map and the console explains a matching expired command. Until the machine reconnects, its displayed mode can lag behind. See [device state reconciliation](docs/decisions/007-device-state-reconciliation.md).

## License

[MIT](LICENSE)
