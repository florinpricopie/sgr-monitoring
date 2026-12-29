# Changelog

## 1.5.0

**Breaking API change for v1.0.0 clients.** The catalog, device detail, command status and notification inbox GET routes return 404. See the [request mapping](docs/api.md#device-read-migration) and [upgrade and rollback guide](docs/releases.md#device-read-cutover).

- Query the catalog with cursor pagination through `devicesConnection`. The backend selects the requested device fields in PostgreSQL.
- Read device details, command status and notifications through `POST /graphql`. Commands and language changes still use REST.
- Use `GET /ready` for database readiness and `BACKEND_GRAPHQL_URL` for simulator bootstrap.

## 1.0.0

First versioned release of the local SGR Monitoring demo.

- Compare machine availability on the map and investigate incidents in the operator console in Romanian or English.
- Reconcile machine state after reconnects and handle duplicate or delayed readings.
- Run the default MQTT stack or explore the optional SQS and real-time scenarios.
- Check database upgrades from schema 008, 012 or 014 and rehearse backup and restore.
- Run the packaged demo on Linux amd64 or arm64. See the [release guide](docs/releases.md) for instructions.
