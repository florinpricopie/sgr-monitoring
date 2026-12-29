# ADR 005 — Order command results against a persisted deadline

**Status** — Accepted

## Context

An operator can close the browser after submitting a command. An MQTT result may arrive just before the deadline and wait on a database lock. Expiry must proceed without an open screen and respect that arrival time.

## Decision

Serialize creation on the device row and enforce one pending command per device with a partial unique index. PostgreSQL sets a ten-second deadline. Commit before publishing. On startup subscribe first, then replay unexpired pending commands with their original IDs. The simulator reuses saved results for duplicates.

The subscriber records receipt time. The [finalizer](../../backend/src/features/commands/application/finalize/finalize-command.handler.ts) accepts a matching pending result received strictly before the deadline. A timely result commits its status and any eligible mode update together.

The [worker](../../backend/src/features/commands/infrastructure/command-expiry.worker.ts) checks overdue commands in batches. It defers locked devices and in-flight results. A new request can also expire its predecessor under lock, waiting for an in-flight result if necessary. GraphQL queries only read committed state.

## Consequences

A read can briefly return pending after the deadline. Clients track the command ID and check again. Run one backend instance because the in-flight tracker is local and the broker session uses a fixed client ID.

Expiry leaves the current mode unchanged. A machine can pause before the deadline and report success too late. [ADR 007](007-device-state-reconciliation.md) describes how telemetry reconciles the operating mode while preserving expiry.
